import { and, desc, eq, gte, inArray, notInArray, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { parseCourtLabels } from "../../shared/courts";
import { FORGOTTEN_AFTER_MS } from "../../shared/homeNights";
import { getFormat } from "../../shared/formats/registry";
import { confirmOptIn, sendOptIn } from "../lib/emailOptIn";
import { teamTable } from "../lib/finals";
import { normalizeTeamFinals } from "../../shared/teamNight";
import { minGamesToRank, pointsPerGame } from "../../shared/standings";
import type { GroupRole, MeResponse, PlayerStatus, SessionStatus, SessionSummary, UserInfo } from "../../shared/types";
import { displayName, isProfileComplete, validateProfile, validateProfileAnswers } from "../../shared/profile";
import { readExtras, type ProfileExtras } from "../../shared/profileExtras";
import type { NotifyKey } from "../../shared/gameTexts";
import { textsConfig } from "../lib/gameTexts";
import { isPref, prefKey, type NotifyTopic, type NotifyWay } from "../../shared/notify";
import { normalizeRemindDays } from "../../shared/reminders";
import { addAsked, parseAsked } from "../../shared/activate";
import { beginnerCourtOf } from "../../shared/formats/pools";
import { normalizeDropAfter } from "../../shared/drop";
import { normalizeNewbieCap } from "../../shared/newbieCap";
import { normalizePrices } from "../../shared/payments";
import { gameSessions, groupMembers, groups, matches, playerResults, rounds, sessionPlayers, user } from "../db/schema";
import type { DB } from "../lib/detail";
import { myRequestOn, pendingCounts, requestsOf } from "../lib/joinRequests";
import type { MyRequest } from "../../shared/joinRequests";
import { pagePathFor } from "../lib/playerPage";
import { isGroupOrganizer, loadPlayersFor, loadTracksFor } from "../lib/detail";
import { PHONE_TAKEN, phoneTakenByAnother } from "../lib/phoneOwner";
import { asInt, inviteCode, newId, now, trimmed } from "../lib/util";
import { inBackground } from "./context";
import type { ApiCtx, AuthedUser } from "./context";

export const groupRoutes = new Hono<ApiCtx>();

async function confirmedCounts(db: DB, sessionIds: string[]): Promise<Map<string, number>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db
    .select({ sessionId: sessionPlayers.sessionId, n: sql<number>`count(*)` })
    .from(sessionPlayers)
    .where(
      and(
        inArray(sessionPlayers.sessionId, sessionIds),
        inArray(sessionPlayers.status, ["confirmed", "checked_in"]),
      ),
    )
    .groupBy(sessionPlayers.sessionId);
  return new Map(rows.map((r) => [r.sessionId, Number(r.n)]));
}

async function winnersFor(
  db: DB,
  sessions: { id: string; fixedTeams: boolean; teamFinals: number; beginnerCourt: boolean; beginnerCourtNo: number; courts: number }[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  // Keep teams together: the winner is the top team of the same table as the podium.
  const teamSessions = sessions.filter((s) => s.fixedTeams);
  const teamNights = teamSessions.map((s) => s.id);
  if (teamNights.length > 0) {
    const [rosters, played] = await Promise.all([loadPlayersFor(db, teamNights), loadTracksFor(db, teamNights)]);
    for (const s of teamSessions) {
      const id = s.id;
      const top = teamTable(s, rosters.get(id) ?? [], played.get(id) ?? { main: [], finals: [] }).rows.find((r) => r.ranked);
      if (top) out.set(id, top.name);
    }
  }
  const solo = sessions.filter((s) => !s.fixedTeams).map((s) => s.id);
  if (solo.length === 0) return out;
  // Beginner-court nights: the winner is the ladder's — the beginner court's games stay out of it.
  const beginnerCourtOfSession = new Map(sessions.filter((s) => s.beginnerCourt).map((s) => [s.id, beginnerCourtOf(s)]));
  const sums = (
    await db
      .select({
        sessionId: playerResults.sessionId,
        playerId: playerResults.playerId,
        court: matches.court,
        track: rounds.track,
        pts: sql<number>`sum(${playerResults.pointsFor})`,
        games: sql<number>`count(*)`,
      })
      .from(playerResults)
      .innerJoin(matches, eq(playerResults.matchId, matches.id))
      .innerJoin(rounds, eq(matches.roundId, rounds.id))
      .where(inArray(playerResults.sessionId, solo))
      .groupBy(playerResults.sessionId, playerResults.playerId, matches.court, rounds.track)
    // The beginner court's own games never count; a main round always does; older rounds held both, split by court.
  ).filter((r) => (r.track === "beginner" ? false : r.track === "main" ? true : r.court !== beginnerCourtOfSession.get(r.sessionId)));
  // Same rule as the standings: most points among players with at least half
  // as many games as the busiest player.
  const bySession = new Map<string, { playerId: string; points: number; played: number }[]>();
  for (const r of sums) {
    const rows = bySession.get(r.sessionId) ?? [];
    const row = rows.find((x) => x.playerId === r.playerId);
    if (row) {
      row.points += Number(r.pts);
      row.played += Number(r.games);
    } else rows.push({ playerId: r.playerId, points: Number(r.pts), played: Number(r.games) });
    bySession.set(r.sessionId, rows);
  }
  const top = new Map<string, { playerId: string }>();
  for (const [sessionId, rows] of bySession) {
    const min = minGamesToRank(rows);
    const best = rows
      .filter((r) => r.played >= min)
      .sort((a, b) => b.points - a.points || pointsPerGame(b) - pointsPerGame(a))[0];
    if (best) top.set(sessionId, best);
  }
  const playerIds = [...top.values()].map((t) => t.playerId);
  if (playerIds.length === 0) return out;
  const names = await db
    .select({ id: sessionPlayers.id, guest: sessionPlayers.guestName, uname: user.name })
    .from(sessionPlayers)
    .leftJoin(user, eq(sessionPlayers.userId, user.id))
    .where(inArray(sessionPlayers.id, playerIds));
  const nameById = new Map(names.map((n) => [n.id, n.uname ?? n.guest ?? "Player"]));
  for (const [sessionId, t] of top) {
    const name = nameById.get(t.playerId);
    if (name) out.set(sessionId, name);
  }
  return out;
}

function toSummary(
  s: typeof gameSessions.$inferSelect,
  group: { name: string; isPersonal: boolean },
  confirmedCount: number,
  winnerName: string | null = null,
  myStatus: PlayerStatus | null = null,
  requests: { mine: MyRequest | null; pending: number } = { mine: null, pending: 0 },
): SessionSummary {
  return {
    id: s.id,
    groupId: s.groupId,
    groupName: group.name,
    groupIsPersonal: group.isPersonal,
    name: s.name,
    status: s.status as SessionStatus,
    startsAt: s.startsAt,
    durationMin: s.durationMin,
    venue: s.venue,
    format: s.format as SessionSummary["format"],
    courts: s.courts,
    maxPlayers: s.maxPlayers,
    pointsPerMatch: s.pointsPerMatch,
    courtLabels: s.courtLabels,
    beginnerCourt: s.beginnerCourt,
    competitiveSitouts: s.competitiveSitouts,
    fixedTeams: s.fixedTeams,
    groupByLevel: s.groupByLevel,
    teamFinals: normalizeTeamFinals(s.teamFinals),
    inviteCode: s.inviteCode,
    confirmedCount,
    winnerName,
    myStatus,
    approval: s.approval,
    myRequest: requests.mine,
    pendingRequests: requests.pending,
  };
}

/** Every user gets one silently-created crew so a session never needs a group first. */
async function personalGroupFor(db: DB, u: AuthedUser): Promise<string> {
  const [existing] = await db
    .select()
    .from(groups)
    .where(and(eq(groups.ownerId, u.id), eq(groups.isPersonal, true)))
    .limit(1);
  if (existing) return existing.id;
  const ts = now();
  const id = newId();
  const first = u.name.trim().split(" ")[0] || "My";
  await db.insert(groups).values({ id, name: `${first}'s sessions`, ownerId: u.id, isPersonal: true, createdAt: ts });
  await db.insert(groupMembers).values({ id: newId(), groupId: id, userId: u.id, role: "organizer", createdAt: ts });
  return id;
}

async function createSession(
  db: DB,
  u: AuthedUser,
  groupId: string,
  body: Record<string, unknown>,
): Promise<{ id: string } | { error: string }> {
  const name = trimmed(body.name, 80);
  if (!name) return { error: "Session name is required" };
  const formatKey = typeof body.format === "string" ? body.format : "americano";
  const format = getFormat(formatKey);
  if (!format) return { error: `Unknown format "${formatKey}"` };
  // Rented court names ("3, 4") decide the count when given.
  const labels = parseCourtLabels(body.courtLabels);
  const courts = labels.length || Math.min(Math.max(asInt(body.courts) ?? 2, 1), 12);
  const maxPlayers = Math.min(Math.max(asInt(body.maxPlayers) ?? 12, format.minPlayers), 64);
  const pointsPerMatch = Math.min(Math.max(asInt(body.pointsPerMatch) ?? format.defaultPoints, 4), 99);
  const startsAt = asInt(body.startsAt);
  const durationRaw = asInt(body.durationMin);
  const durationMin = durationRaw == null ? 90 : durationRaw <= 0 ? null : Math.min(durationRaw, 600);
  const venue = trimmed(body.venue, 80);

  const ts = now();
  const id = newId();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await db.insert(gameSessions).values({
        id,
        groupId,
        name,
        venue,
        startsAt,
        durationMin,
        courts,
        courtLabels: labels.length ? labels.join(",") : null,
        maxPlayers,
        pointsPerMatch,
        format: format.key,
        mixedPairs: body.mixedPairs === true,
        groupByLevel: body.groupByLevel === true,
        fixedTeams: body.fixedTeams === true,
        teamFinals: body.fixedTeams === true ? normalizeTeamFinals(body.teamFinals) : 0,
        beginnerCourt: body.beginnerCourt === true && body.fixedTeams !== true,
        beginnerCourtNo: beginnerCourtOf({ beginnerCourtNo: asInt(body.beginnerCourtNo), courts }),
        beginnerCourtCoached: body.beginnerCourtCoached === true,
        maxNewbies: normalizeNewbieCap(body.maxNewbies),
        competitiveSitouts: body.competitiveSitouts === true,
        competitiveAfterRound: normalizeDropAfter(body.competitiveAfterRound),
        ...normalizePrices(body),
        paymentRemindDays: normalizeRemindDays(body.paymentRemindDays),
        approval: body.approval === true,
        status: "draft",
        inviteCode: inviteCode(),
        createdBy: u.id,
        createdAt: ts,
        updatedAt: ts,
      });
      break;
    } catch (err) {
      if (attempt === 2) throw err; // invite code collision is the only expected cause
    }
  }
  return { id };
}

function toUserInfo(u: AuthedUser): UserInfo {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    emailVerified: u.emailVerified,
    phoneVerified: u.phoneVerified,
    gameEmailConfirmed: u.gameEmailConfirmed,
    photo: u.photo,
    isOrganizer: u.isOrganizer,
    isAdmin: u.isAdmin,
    profileComplete: isProfileComplete(u),
    firstName: u.firstName,
    lastName: u.lastName,
    phone: u.phone,
    dob: u.dob,
    gender: u.gender,
    level: u.level,
    playtomicLevel: u.playtomicLevel,
    playsTennis: u.playsTennis,
    ntrp: u.ntrp,
    instagram: u.instagram,
    heardFrom: u.heardFrom,
    showBirthday: u.showBirthday,
    showInstagram: u.showInstagram,
    gameWhatsapp: u.gameWhatsapp,
    gameTexts: u.gameTexts,
    gameEmail: u.gameEmail,
    publicPhoto: u.publicPhoto,
    notify: u.notify,
    asked: u.asked,
  };
}

/** When they said yes or no to each way of hearing about new games, kept with the answer. */
const consentStamp = (u: AuthedUser, extras: Partial<ProfileExtras>) => {
  const changed = (key: NotifyKey) => extras[key] !== undefined && extras[key] !== u[key];
  return {
    ...(changed("gameTexts") && { gameTextsAt: now() }),
    ...(changed("gameWhatsapp") && { gameWhatsappAt: now() }),
    ...(changed("gameEmail") && { gameEmailAt: now() }),
  };
};

/** They just picked Email for new games: it counts once they tap the link we send. */
function askToConfirm(c: Context<ApiCtx>, extras: Partial<ProfileExtras>): void {
  const u = c.get("user")!;
  if (extras.gameEmail && !u.gameEmail && !u.gameEmailConfirmed) inBackground(c, sendOptIn(c.env, c.get("db"), u));
}

groupRoutes.post("/me/game-email", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.gameEmail || u.gameEmailConfirmed) return c.json({ error: "There's nothing to confirm" }, 400);
  return (await sendOptIn(c.env, c.get("db"), u)) ? c.json({ ok: true }) : c.json({ error: "We couldn't send it. Wait a minute and try again." }, 429);
});

/** One switch on the Notifications page: `{ topic, way, on }`. Written as one key, so two quick taps can't undo each other. */
groupRoutes.put("/me/notifications", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const body = (await c.req.json().catch(() => ({}))) as { topic?: unknown; way?: unknown; on?: unknown };
  if (!isPref(body.topic, body.way) || typeof body.on !== "boolean") return c.json({ error: "Pick a notification" }, 400);
  const way = body.way as NotifyWay;
  const path = `$.${prefKey(body.topic as NotifyTopic, way)}`;
  await c
    .get("db")
    .update(user)
    .set({ notify: sql`json_set(coalesce(${user.notify}, '{}'), ${path}, json(${body.on ? "true" : "false"}))`, ...(way === "sms" && { notifySmsAt: now() }) })
    .where(eq(user.id, u.id));
  return c.json({ ok: true });
});

/** The link in that email. No sign-in: whoever has it can open that inbox. */
groupRoutes.post("/game-email/confirm", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { token?: unknown };
  const ok = typeof body.token === "string" && (await confirmOptIn(c.env, c.get("db"), body.token));
  return ok ? c.json({ ok: true }) : c.json({ error: "This link has expired" }, 400);
});

// The player profile: everything we ask once at registration. Validation is
// shared with the form (src/shared/profile.ts). `name` is kept as "First Last"
// so standings, rosters and guest-claiming keep working unchanged.
groupRoutes.put("/me/profile", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const body = await c.req.json().catch(() => ({}));
  const result = validateProfile(body);
  if (!result.ok) return c.json({ error: result.error }, 400);
  const more = readExtras(body);
  if (!more.ok) return c.json({ error: more.error }, 400);
  const p = result.profile;
  const phoneChanged = p.phone !== u.phone;
  if (phoneChanged && (await phoneTakenByAnother(db, p.phone, u.id))) return c.json({ error: PHONE_TAKEN }, 400);
  await db
    .update(user)
    .set({
      // A new number hasn't been confirmed by a texted code yet.
      ...(phoneChanged ? { phoneVerified: false } : {}),
      name: displayName(p),
      firstName: p.firstName,
      lastName: p.lastName,
      phone: p.phone,
      dob: p.dob,
      gender: p.gender,
      level: p.level,
      playtomicLevel: p.playtomicLevel,
      ...more.extras,
      ...consentStamp(u, more.extras),
      updatedAt: new Date(),
    })
    .where(eq(user.id, u.id));
  await pagePathFor(db, u.id); // their name now leads to their profile
  askToConfirm(c, more.extras);
  return c.json({ user: toUserInfo({ ...u, ...p, ...more.extras, phoneVerified: u.phoneVerified && !phoneChanged, name: displayName(p) }) });
});

// Some answers at a time, as the "Activate your profile" steps are gone
// through: only what's in the body changes. `asked` lists the questions just
// shown, so a skipped optional one isn't asked again.
groupRoutes.patch("/me/profile", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({}) as Record<string, unknown>);
  const result = validateProfileAnswers(body);
  if (!result.ok) return c.json({ error: result.error }, 400);
  const more = readExtras(body);
  if (!more.ok) return c.json({ error: more.error }, 400);
  const p = result.profile;
  const phoneChanged = p.phone !== undefined && p.phone !== u.phone;
  if (p.phone && phoneChanged && (await phoneTakenByAnother(db, p.phone, u.id))) return c.json({ error: PHONE_TAKEN }, 400);
  const firstName = p.firstName ?? u.firstName;
  const lastName = p.lastName ?? u.lastName;
  const name = p.firstName || p.lastName ? displayName({ firstName: firstName ?? "", lastName: lastName ?? "" }) : u.name;
  const asked = addAsked(u.asked, body.asked);
  await db
    .update(user)
    .set({ ...p, ...more.extras, ...consentStamp(u, more.extras), ...(phoneChanged ? { phoneVerified: false } : {}), name, profileAsked: asked, updatedAt: new Date() })
    .where(eq(user.id, u.id));
  await pagePathFor(db, u.id); // their name now leads to their profile
  askToConfirm(c, more.extras);
  return c.json({ user: toUserInfo({ ...u, ...p, ...more.extras, phoneVerified: u.phoneVerified && !phoneChanged, name, asked: parseAsked(asked) }) });
});

/** Just the profile, without the tournaments: cheap enough to ask on every visit. */
groupRoutes.get("/me/profile", (c) => {
  const u = c.get("user");
  return u ? c.json({ user: toUserInfo(u), smsReady: textsConfig(c.env) !== null }) : c.json({ error: "Sign in required" }, 401);
});

groupRoutes.get("/me", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");

  const memberships = await db
    .select({
      groupId: groupMembers.groupId,
      role: groupMembers.role,
      name: groups.name,
      ownerId: groups.ownerId,
      isPersonal: groups.isPersonal,
    })
    .from(groupMembers)
    .innerJoin(groups, eq(groupMembers.groupId, groups.id))
    .where(eq(groupMembers.userId, u.id));
  const groupIds = memberships.map((m) => m.groupId);

  const memberCounts = new Map<string, number>();
  if (groupIds.length > 0) {
    const rows = await db
      .select({ groupId: groupMembers.groupId, n: sql<number>`count(*)` })
      .from(groupMembers)
      .where(inArray(groupMembers.groupId, groupIds))
      .groupBy(groupMembers.groupId);
    for (const r of rows) memberCounts.set(r.groupId, Number(r.n));
  }

  // An admin runs the club, whichever of the admin accounts set a tournament up: they see them all.
  // Everyone else sees the tournaments of the crews they're in, plus any night that's open for signup,
  // so someone who signed up on their own has something to join.
  const notCancelled = notInArray(gameSessions.status, ["cancelled"]);
  const openToAll = and(eq(gameSessions.status, "open"), gte(gameSessions.startsAt, now() - FORGOTTEN_AFTER_MS));
  const visible = groupIds.length > 0 ? or(inArray(gameSessions.groupId, groupIds), openToAll) : openToAll;
  const [rows, spots] = await Promise.all([
    db
      .select({ s: gameSessions, groupName: groups.name, groupIsPersonal: groups.isPersonal })
      .from(gameSessions)
      .innerJoin(groups, eq(gameSessions.groupId, groups.id))
      .where(u.isAdmin ? notCancelled : and(visible, notCancelled))
      .orderBy(desc(gameSessions.createdAt))
      .limit(u.isAdmin ? 80 : 40),
    db
      .select({ sessionId: sessionPlayers.sessionId, status: sessionPlayers.status })
      .from(sessionPlayers)
      .where(eq(sessionPlayers.userId, u.id)),
  ]);
  const myStatus = new Map(spots.map((p) => [p.sessionId, p.status as PlayerStatus]));
  const counts = await confirmedCounts(db, rows.map((r) => r.s.id));
  const winners = await winnersFor(
    db,
    rows.filter((r) => r.s.status === "complete").map((r) => r.s),
  );
  const runs = (s: typeof gameSessions.$inferSelect) => u.isAdmin || (u.isOrganizer && s.createdBy === u.id);
  const coming = rows.map((r) => r.s).filter((s) => !["complete", "cancelled"].includes(s.status));
  const [pending, asked] = await Promise.all([pendingCounts(db, coming.filter(runs).map((s) => s.id)), requestsOf(db, u.id)]);
  const sessions = rows.map((r) =>
    toSummary(
      r.s,
      { name: r.groupName, isPersonal: r.groupIsPersonal },
      counts.get(r.s.id) ?? 0,
      winners.get(r.s.id) ?? null,
      myStatus.get(r.s.id) ?? null,
      { mine: myRequestOn(r.s, asked.get(r.s.id)), pending: pending.get(r.s.id) ?? 0 },
    ),
  );

  const res: MeResponse = {
    user: toUserInfo(u),
    groups: memberships.map((m) => ({
      id: m.groupId,
      name: m.name,
      role: (m.ownerId === u.id ? "organizer" : m.role) as GroupRole,
      memberCount: memberCounts.get(m.groupId) ?? 0,
      isPersonal: m.isPersonal,
    })),
    sessions,
  };
  return c.json(res);
});

const ORGANIZERS_ONLY = "Only organizers can create nights";

// Session-first: create without choosing a crew (lands in the personal one).
groupRoutes.post("/sessions", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isOrganizer) return c.json({ error: ORGANIZERS_ONLY }, 403);
  const db = c.get("db");
  const body = await c.req.json().catch(() => ({}));
  const groupId = await personalGroupFor(db, u);
  const result = await createSession(db, u, groupId, body);
  if ("error" in result) return c.json({ error: result.error }, 400);

  // "Bring back the players from …": the recurring-crew feature without a crew.
  const sourceId = typeof body.copyPlayersFrom === "string" ? body.copyPlayersFrom : null;
  if (sourceId) {
    const [source] = await db.select().from(gameSessions).where(eq(gameSessions.id, sourceId)).limit(1);
    const allowed =
      source && (u.isAdmin || source.createdBy === u.id || (await isGroupOrganizer(db, source.groupId, u.id)));
    if (allowed) {
      const players = await db
        .select()
        .from(sessionPlayers)
        .where(
          and(eq(sessionPlayers.sessionId, sourceId), inArray(sessionPlayers.status, ["confirmed", "checked_in"])),
        );
      const ts = now();
      const sorted = players.sort((a, b) => a.joinedAt - b.joinedAt);
      // New ids for the new session; fixed pairs come along when both partners do.
      const newIdOf = new Map(sorted.map((p) => [p.id, newId()]));
      const rows = sorted.map((p, i) => ({
        id: newIdOf.get(p.id)!,
        sessionId: result.id,
        userId: p.userId,
        guestName: p.guestName,
        status: "confirmed",
        joinedAt: ts + i,
        checkedInAt: null,
        gender: p.gender,
        level: p.level,
        partnerId: p.partnerId ? (newIdOf.get(p.partnerId) ?? null) : null,
        newbie: p.newbie,
      }));
      // D1 caps a statement at 100 bound parameters (10 per row here), so a big
      // roster goes in chunks — batched, so it lands all or nothing.
      const inserts = [];
      for (let i = 0; i < rows.length; i += 9) inserts.push(db.insert(sessionPlayers).values(rows.slice(i, i + 9)));
      if (inserts.length > 0) await db.batch(inserts as [(typeof inserts)[number], ...(typeof inserts)[number][]]);
    }
  }
  return c.json(result);
});

groupRoutes.post("/groups", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isOrganizer) return c.json({ error: ORGANIZERS_ONLY }, 403);
  const db = c.get("db");
  const body = await c.req.json().catch(() => ({}));
  const name = trimmed(body.name, 60);
  if (!name) return c.json({ error: "Crew name is required" }, 400);
  const ts = now();
  const id = newId();
  await db.insert(groups).values({ id, name, ownerId: u.id, isPersonal: false, createdAt: ts });
  await db.insert(groupMembers).values({
    id: newId(),
    groupId: id,
    userId: u.id,
    role: "organizer",
    createdAt: ts,
  });
  return c.json({ id });
});

groupRoutes.get("/groups/:id", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const id = c.req.param("id");

  const [g] = await db.select().from(groups).where(eq(groups.id, id)).limit(1);
  if (!g) return c.json({ error: "Crew not found" }, 404);

  const members = await db
    .select({ userId: groupMembers.userId, role: groupMembers.role, joinedAt: groupMembers.createdAt, name: user.name })
    .from(groupMembers)
    .innerJoin(user, eq(groupMembers.userId, user.id))
    .where(eq(groupMembers.groupId, id));
  const me = members.find((m) => m.userId === u.id);
  if (!me) return c.json({ error: "You're not a member of this crew" }, 403);

  const sessionRows = await db
    .select()
    .from(gameSessions)
    .where(eq(gameSessions.groupId, id))
    .orderBy(desc(gameSessions.createdAt))
    .limit(100);
  const counts = await confirmedCounts(db, sessionRows.map((s) => s.id));
  const winners = await winnersFor(
    db,
    sessionRows.filter((s) => s.status === "complete"),
  );

  const myRole: GroupRole = g.ownerId === u.id ? "organizer" : (me.role as GroupRole);
  return c.json({
    id: g.id,
    name: g.name,
    myRole,
    members: members
      .map((m) => ({
        userId: m.userId,
        name: m.name,
        role: (g.ownerId === m.userId ? "organizer" : m.role) as GroupRole,
        joinedAt: m.joinedAt,
      }))
      .sort((a, b) => a.joinedAt - b.joinedAt),
    sessions: sessionRows.map((s) =>
      toSummary(s, { name: g.name, isPersonal: g.isPersonal }, counts.get(s.id) ?? 0, winners.get(s.id) ?? null),
    ),
  });
});

groupRoutes.post("/groups/:id/sessions", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const groupId = c.req.param("id");
  if (!u.isOrganizer) return c.json({ error: ORGANIZERS_ONLY }, 403);
  if (!(await isGroupOrganizer(db, groupId, u.id))) {
    return c.json({ error: "Only crew organizers can create sessions" }, 403);
  }
  const body = await c.req.json().catch(() => ({}));
  const result = await createSession(db, u, groupId, body);
  if ("error" in result) return c.json({ error: result.error }, 400);
  return c.json(result);
});

groupRoutes.patch("/groups/:id/members/:userId", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const groupId = c.req.param("id");
  const targetId = c.req.param("userId");
  if (!u.isOrganizer || !(await isGroupOrganizer(db, groupId, u.id))) {
    return c.json({ error: "Only organizers can change roles" }, 403);
  }
  const [g] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!g) return c.json({ error: "Crew not found" }, 404);
  if (targetId === g.ownerId) return c.json({ error: "The crew owner is always an organizer" }, 400);
  const body = await c.req.json().catch(() => ({}));
  const role = body.role === "organizer" ? "organizer" : "member";
  await db
    .update(groupMembers)
    .set({ role })
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetId)));
  return c.json({ ok: true });
});

groupRoutes.delete("/groups/:id/members/:userId", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const groupId = c.req.param("id");
  const targetId = c.req.param("userId");
  const self = targetId === u.id;
  if (!self && !(u.isOrganizer && (await isGroupOrganizer(db, groupId, u.id)))) {
    return c.json({ error: "Only organizers can remove members" }, 403);
  }
  const [g] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!g) return c.json({ error: "Crew not found" }, 404);
  if (targetId === g.ownerId) return c.json({ error: "The crew owner can't be removed" }, 400);
  await db
    .delete(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, targetId)));
  return c.json({ ok: true });
});
