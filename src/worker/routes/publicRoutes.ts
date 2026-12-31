import { crowdOf, standbyOf } from "../../shared/crowd";
import { nightIcs } from "../../shared/calendar";
import { fitCourtLabels, parseCourtLabels } from "../../shared/courts";
import { and, desc, eq, isNotNull, like } from "drizzle-orm";
import { Hono } from "hono";
import type { ResultsData, JoinInfo, PlayerStatus, SessionStatus } from "../../shared/types";
import { teamTable } from "../lib/finals";
import { teamInfoFor } from "../lib/teamInfo";
import { inviterOf, teamUp } from "./partners";
import { loadRoster } from "../lib/teams";
import { normalizeTeamFinals, partnerIn } from "../../shared/teamNight";
import { computeStandings } from "../../shared/standings";
import { groupMembers, sessionPlayers, verification } from "../db/schema";
import type { DB } from "../lib/detail";
import { beginnerTable, isCoached, loadPlayers, loadRounds, loadSessionByCode, loadTracks, poolStandings, splitTables } from "../lib/detail";
import { parseGender } from "../../shared/genders";
import type { Gender } from "../../shared/genders";
import { NEWBIE, isNewbie, normalizeLevel, parseLevel } from "../../shared/levels";
import { isProfileComplete } from "../../shared/profile";
import { isTestPlayerName } from "../../shared/testPlayers";
import { beginnerCourtOf } from "../../shared/formats/pools";
import { keepBeginnerGame } from "../lib/engine";
import { newbieSpotsLeft } from "../../shared/newbieCap";
import { myPayment } from "../lib/payments";
import { priceFor, pricesVary } from "../../shared/payments";
import { newId, now, trimmed } from "../lib/util";
import { readContact } from "../../shared/contact";
import { checkAccount } from "../lib/signInCheck";
import { timeZoneOf } from "../lib/whatsapp";
import { inBackground } from "./context";
import type { ApiCtx } from "./context";
import { emailAboutNight } from "../lib/nightEmails";

export const publicRoutes = new Hono<ApiCtx>();

// Local-development only: lets tests read the latest sign-in code instead of
// an inbox. Gated on DEV_MODE=1, which only .dev.vars ever sets — the check
// happens per request, and production has no DEV_MODE var.
publicRoutes.get("/dev/otp", async (c) => {
  if (c.env.DEV_MODE !== "1") return c.json({ error: "Not found" }, 404);
  const email = (c.req.query("email") ?? "").toLowerCase();
  // Phone codes are stored under the number itself ("+15125550123"); a "+" in a query string arrives as a space.
  const phone = (c.req.query("phone") ?? "").trim().replace(/^(\d)/, "+$1");
  if (!email && !phone) return c.json({ error: "email or phone required" }, 400);
  const db = c.get("db");
  const [row] = await db
    .select()
    .from(verification)
    .where(phone ? eq(verification.identifier, phone) : like(verification.identifier, `%otp%${email}%`))
    .orderBy(desc(verification.createdAt))
    .limit(1);
  if (!row) return c.json({ error: "No code found" }, 404);
  return c.json({ identifier: row.identifier, value: row.value });
});

// The sign-in screen's one box: do we know this number or email? (See lib/signInCheck.ts for what limits it.)
publicRoutes.post("/sign-in/check", async (c) => {
  const body = await c.req.json().catch(() => ({}));
  const read = readContact(trimmed(body.contact, 254) ?? "", "");
  if ("problem" in read) return c.json({ error: read.problem }, 400);
  const account = await checkAccount(c.env, c.get("db"), read.contact, c.req.header("cf-connecting-ip") ?? "");
  return c.json({ account });
});

/** The gender a player last gave, so they don't answer every session. */
async function rememberedGender(db: DB, userId: string): Promise<Gender | null> {
  const [row] = await db
    .select({ gender: sessionPlayers.gender })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.userId, userId), isNotNull(sessionPlayers.gender)))
    .orderBy(desc(sessionPlayers.joinedAt))
    .limit(1);
  return parseGender(row?.gender);
}

/** The level a player last had (their own or the organizer's rating), so they don't answer every session. */
async function rememberedLevel(db: DB, userId: string): Promise<number | null> {
  const [row] = await db
    .select({ level: sessionPlayers.level })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.userId, userId), isNotNull(sessionPlayers.level)))
    .orderBy(desc(sessionPlayers.joinedAt))
    .limit(1);
  return normalizeLevel(row?.level);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const firstName = (s: string) => norm(s).split(" ")[0] ?? "";

/**
 * Organizers often pre-add people by first name ("Daniel"), then the same
 * person joins with an account ("Daniel Bogatin"). If exactly one unclaimed
 * guest matches the account's name, the guest entry becomes theirs instead of
 * a duplicate. Ambiguous cases ("Brandon P" and "Brandon P2") are left for the
 * organizer's merge button.
 */
function claimableGuest<T extends { userId: string | null; guestName: string | null; status: string }>(
  players: T[],
  userName: string | null | undefined,
): T | null {
  if (!userName) return null;
  // Stand-ins from a dry run ("Test-Jessica") are never somebody's entry.
  const guests = players.filter((p) => !p.userId && p.guestName && p.status !== "dropped" && !isTestPlayerName(p.guestName));
  const exact = guests.filter((p) => norm(p.guestName!) === norm(userName));
  if (exact.length === 1) return exact[0];
  const byFirst = guests.filter((p) => firstName(p.guestName!) === firstName(userName));
  return byFirst.length === 1 ? byFirst[0] : null;
}

// Public info for an invite link — enough to decide to join.
publicRoutes.get("/join/:code", async (c) => {
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  if (!loaded) return c.json({ error: "That invite link doesn't exist" }, 404);
  const { session, groupName } = loaded;
  const players = await db
    .select()
    .from(sessionPlayers)
    .where(eq(sessionPlayers.sessionId, session.id));

  const u = c.get("user");
  const mine = u ? players.find((p) => p.userId === u.id) : undefined;
  // This night's answer, else the profile, else whatever they last said.
  const myGender = parseGender(mine?.gender) ?? u?.gender ?? (u ? await rememberedGender(db, u.id) : null);
  const myLevel = normalizeLevel(mine?.level) ?? u?.level ?? (u ? await rememberedLevel(db, u.id) : null);
  const roster = mine || session.fixedTeams ? await loadPlayers(db, session.id) : [];
  const team = await teamInfoFor(db, session, roster, players, mine, c.req.query("with"), timeZoneOf(c.env));
  const payment = mine ? await myPayment(db, session, roster.find((p) => p.id === mine.id), timeZoneOf(c.env)) : null;
  // Not in yet: the price for the gender picked on the page, so it's right before they tap Join.
  const quoted =
    u || !pricesVary(session)
      ? priceFor(session, parseGender(c.req.query("gender")) ?? myGender)
      : null;
  // Names and photos are for the night's own people, never for whoever opens the invite.
  const onTheNight = !!mine && mine.status !== "dropped";
  const owes = payment?.status === "unpaid" && !!payment.amountCents && mine?.status !== "waitlist";
  const info: JoinInfo = {
    sessionId: session.id,
    name: session.name,
    groupName,
    venue: session.venue,
    startsAt: session.startsAt,
    durationMin: session.durationMin,
    status: session.status as SessionStatus,
    format: session.format as JoinInfo["format"],
    courts: session.courts,
    maxPlayers: session.maxPlayers,
    pointsPerMatch: session.pointsPerMatch,
    confirmedCount: players.filter((p) => p.status === "confirmed" || p.status === "checked_in").length,
    waitlistCount: players.filter((p) => p.status === "waitlist").length,
    // The round in play (a round dealt on deck doesn't count yet), else how many were played.
    roundsPlayed: await loadRounds(db, session.id).then((r) => r.find((x) => !x.complete)?.number ?? r.length),
    profileNight: session.profileNight,
    myStatus: (mine?.status as PlayerStatus) ?? null,
    myProfileComplete: u ? isProfileComplete(u) : null,
    myGender,
    myLevel,
    mixedPairs: session.mixedPairs,
    groupByLevel: session.groupByLevel,
    fixedTeams: session.fixedTeams,
    team,
    beginnerCourt: session.beginnerCourt,
    newbieSpotsLeft: newbieSpotsLeft(session, players),
    competitiveSitouts: session.competitiveSitouts,
    myPartner: mine?.partnerId ? (roster.find((p) => p.id === mine.partnerId)?.name ?? null) : null,
    charging: session.priceCents != null,
    myPriceCents: payment ? payment.amountCents : quoted,
    myPaymentStatus: payment?.status ?? null,
    crowd: onTheNight && !owes ? crowdOf(roster) : null,
    standby: mine?.status === "waitlist" ? standbyOf(roster, mine.id) : null,
  };
  return c.json(info);
});

// The night as a calendar file, for "Add to my calendar". Nothing in it that the invite doesn't show.
publicRoutes.get("/join/:code/calendar.ics", async (c) => {
  const loaded = await loadSessionByCode(c.get("db"), c.req.param("code"));
  if (!loaded || loaded.session.startsAt == null) return c.json({ error: "No date set for this night yet" }, 404);
  const { session } = loaded;
  const ics = nightIcs({
    id: session.id,
    name: session.name,
    venue: session.venue,
    startsAt: session.startsAt!,
    durationMin: session.durationMin,
    url: `${new URL(c.req.url).origin}/join/${c.req.param("code")}`,
  });
  return c.body(ics, 200, {
    "content-type": "text/calendar; charset=utf-8",
    "content-disposition": 'inline; filename="bh-padel.ics"',
    "cache-control": "no-store",
  });
});

// Join via invite link → confirmed, or waitlist when full (plan §8). The link
// keeps working once the game is on: late arrivals join themselves and are
// dealt in from the next round (there's no separate check-in any more).
publicRoutes.post("/join/:code", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  if (!loaded) return c.json({ error: "That invite link doesn't exist" }, 404);
  const { session } = loaded;
  if (!["open", "checkin", "active"].includes(session.status)) {
    const msg = session.status === "draft" ? "Signup hasn't opened yet — check back soon" : "This session is over";
    return c.json({ error: msg }, 400);
  }
  const body = await c.req.json().catch(() => ({}));
  const playing = ["checkin", "active"].includes(session.status);
  const here = playing;

  const players = await db
    .select()
    .from(sessionPlayers)
    .where(eq(sessionPlayers.sessionId, session.id));
  const taken = players.filter((p) => p.status === "confirmed" || p.status === "checked_in").length;
  const requestedGender = parseGender(body.gender);
  const requestedLevel = parseLevel(body.level);
  const existing = players.find((p) => p.userId === u.id);
  // "You're in", or their place in line. Someone joining a game that's on is at the courts already.
  const emailThem = (playerId: string, status: string) => {
    if (!playing) inBackground(c, emailAboutNight(c.env, db, session.id, status === "waitlist" ? "waitlisted" : "signed_up", [playerId]));
  };
  // Signed up with a friend's partner link: tapping it is their yes, sending it was the friend's.
  const pairUp = async (playerId: string) => {
    if (!session.fixedTeams || session.status !== "open") return;
    const roster = await loadRoster(db, session.id);
    const from = inviterOf(roster, body.with);
    const me = roster.find((p) => p.id === playerId);
    if (from && me && from.id !== me.id && !partnerIn(roster, from) && !partnerIn(roster, me)) await teamUp(c, session, roster, from.id, me.id, [from.id]);
  };
  // The profile is the default for every night; the join page can still override for this one.
  const gender = requestedGender ?? u.gender ?? (await rememberedGender(db, u.id));
  const level = requestedLevel ?? normalizeLevel(existing?.level) ?? u.level ?? (await rememberedLevel(db, u.id));
  // The newbie cap: once the newbie places are gone, a Newbie signing up waits like anyone on a full night.
  const newbiesFull = (existing?.newbie || isNewbie(level)) && newbieSpotsLeft(session, players) === 0;
  const target: PlayerStatus = taken >= session.maxPlayers || newbiesFull ? "waitlist" : here ? "checked_in" : "confirmed";
  const checkedInAt = target === "checked_in" ? now() : null;

  if (existing) {
    const changes: Partial<typeof sessionPlayers.$inferInsert> = {};
    if (existing.status === "dropped") {
      Object.assign(changes, { status: target, joinedAt: now(), checkedInAt });
    } else if (existing.status === "confirmed" && here) {
      Object.assign(changes, { status: "checked_in", checkedInAt: now() });
    }
    if (requestedGender != null) changes.gender = requestedGender;
    if (requestedLevel != null) changes.level = requestedLevel;
    if (Object.keys(changes).length > 0) {
      await db.update(sessionPlayers).set(changes).where(eq(sessionPlayers.id, existing.id));
    }
    await pairUp(existing.id);
    if (changes.status) emailThem(existing.id, changes.status);
    return c.json({ status: changes.status ?? existing.status });
  }

  const guest = claimableGuest(players, u.name);
  if (guest) {
    // The organizer already added this person by name — take that entry over.
    const status = here && guest.status === "confirmed" ? "checked_in" : guest.status;
    await db
      .update(sessionPlayers)
      .set({
        userId: u.id,
        guestName: null,
        status,
        checkedInAt: status === "checked_in" ? (guest.checkedInAt ?? now()) : guest.checkedInAt,
        gender: parseGender(guest.gender) ?? gender,
        // A level the organizer already gave this guest wins over the player's own.
        level: guest.newbie ? NEWBIE : (normalizeLevel(guest.level) ?? level),
        // A self-declared Newbie arrives tagged for the beginner court (the organizer's tag stays if already set).
        newbie: guest.newbie || isNewbie(normalizeLevel(guest.level) ?? level),
      })
      .where(eq(sessionPlayers.id, guest.id));
    await pairUp(guest.id);
    emailThem(guest.id, status);
    return c.json({ status });
  }

  const playerId = newId();
  await db.insert(sessionPlayers).values({
    id: playerId,
    sessionId: session.id,
    userId: u.id,
    guestName: null,
    status: target,
    joinedAt: now(),
    checkedInAt,
    gender,
    level,
    // A self-declared Newbie arrives tagged for the beginner court; the organizer can untag them.
    newbie: isNewbie(level),
  });
  // A fourth newbie arriving is what the beginner court was waiting for.
  if (isNewbie(level)) await keepBeginnerGame(db, session);

  // Joining a session makes you part of its group (recurring-group model, plan §18).
  const [membership] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, session.groupId), eq(groupMembers.userId, u.id)))
    .limit(1);
  if (!membership) {
    await db.insert(groupMembers).values({
      id: newId(),
      groupId: session.groupId,
      userId: u.id,
      role: "member",
      createdAt: now(),
    });
  }
  await pairUp(playerId);
  emailThem(playerId, target);
  return c.json({ status: target });
});

// Read-only public results for the invite code (the join page shows them once the night is over).
publicRoutes.get("/results/:code", async (c) => {
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session, groupName } = loaded;
  const players = await loadPlayers(db, session.id);
  const tracks = await loadTracks(db, session.id);
  const { main: rounds, beginner: beginnerGames } = tracks;
  const teams = session.fixedTeams ? teamTable(session, players, tracks) : null;
  const tables = splitTables(session, players) ? poolStandings(players, [...rounds, ...beginnerGames], beginnerCourtOf(session)) : null;
  const onBoard = (s: { playerId: string; played: number }) => {
    const p = players.find((x) => x.id === s.playerId);
    return s.played > 0 || p?.status === "checked_in";
  };
  const board: ResultsData = {
    name: session.name,
    groupName,
    status: session.status as SessionStatus,
    format: session.format as ResultsData["format"],
    pointsPerMatch: session.pointsPerMatch,
    courtLabels: fitCourtLabels(parseCourtLabels(session.courtLabels ?? ""), session.courts),
    players: players.map((p) => ({ id: p.id, name: p.name, ...(c.get("user") && { page: p.page }) })),
    rounds,
    // People who never made it onto a court don't belong on the TV.
    standings: (tables ? tables.ladder : computeStandings(players, rounds)).filter(onBoard),
    teamStandings: teams?.rows,
    teamFinals: normalizeTeamFinals(session.teamFinals),
    finalsRounds: tracks.finals,
    finalPlaces: teams?.places ?? null,
    beginnerStandings: beginnerTable(isCoached(session), tables?.beginner)?.filter(onBoard),
  };
  return c.json(board);
});
