import { crowdOf, standbyOf } from "../../shared/crowd";
import { nightIcs } from "../../shared/calendar";
import { fitCourtLabels, parseCourtLabels } from "../../shared/courts";
import { and, desc, eq, like } from "drizzle-orm";
import { Hono } from "hono";
import type { ResultsData, JoinInfo, PlayerStatus, SessionStatus } from "../../shared/types";
import { teamTable } from "../lib/finals";
import { teamInfoFor } from "../lib/teamInfo";
import { normalizeTeamFinals } from "../../shared/teamNight";
import { computeStandings } from "../../shared/standings";
import { sessionPlayers, verification } from "../db/schema";
import { beginnerTable, isCoached, loadPlayers, loadRounds, loadSessionByCode, loadTracks, poolStandings, splitTables } from "../lib/detail";
import { parseGender } from "../../shared/genders";
import { normalizeLevel, parseLevel } from "../../shared/levels";
import { isProfileComplete } from "../../shared/profile";
import { beginnerCourtOf } from "../../shared/formats/pools";
import { newbieSpotsLeft } from "../../shared/newbieCap";
import { enrol, rememberedGender, rememberedLevel } from "../lib/enrol";
import { askToJoin, myRequestOn, needsApproval, requestOf, settleRequest, tellOrganizer } from "../lib/joinRequests";
import { canManage } from "./sessions";
import { myPayment } from "../lib/payments";
import { priceFor, pricesVary } from "../../shared/payments";
import { trimmed } from "../lib/util";
import { readContact } from "../../shared/contact";
import { checkAccount } from "../lib/signInCheck";
import { timeZoneOf } from "../lib/whatsapp";
import { myWhatsapp, sendWhatsappCheck } from "../lib/whatsappCheck";
import { inBackground } from "./context";
import type { ApiCtx } from "./context";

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
  const myRequest = u && !onTheNight ? myRequestOn(session, (await requestOf(db, session.id, u.id))?.status) : null;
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
    approval: needsApproval(session),
    runsIt: await canManage(db, session, u),
    myRequest,
    myWhatsapp: u && myRequest === "pending" && session.whatsappCheck ? await myWhatsapp(db, session.id, u.id) : null,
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
    // Approved players see who else is in before they pay.
    crowd: onTheNight && (!owes || needsApproval(session)) ? crowdOf(roster) : null,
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
  const picks = { gender: parseGender(body.gender), level: parseLevel(body.level), partnerCode: trimmed(body.with, 64) };
  const [asked, mine] = await Promise.all([
    requestOf(db, session.id, u.id),
    db.select({ status: sessionPlayers.status }).from(sessionPlayers).where(and(eq(sessionPlayers.sessionId, session.id), eq(sessionPlayers.userId, u.id))).limit(1),
  ]);
  const onIt = mine.length > 0 && mine[0].status !== "dropped";
  // Whoever runs the night doesn't ask themselves, and someone with a place keeps it.
  if (!onIt && (asked?.status === "declined" || needsApproval(session)) && !(await canManage(db, session, u))) {
    if (asked?.status === "declined") return c.json({ error: "The organizer couldn't fit you in this time" }, 403);
    if (asked?.status === "pending") return c.json({ status: "requested" });
    // The organizer decides from the profile, so it's part of asking.
    if (!isProfileComplete(u)) return c.json({ error: "Finish your profile first, it goes with your request" }, 400);
    const { first } = await askToJoin(db, session.id, u.id, picks);
    if (first) inBackground(c, tellOrganizer(c.env, db, session, u.id));
    // Once the game is on they're standing at the courts, not waiting for a message.
    if (session.whatsappCheck && session.status === "open") inBackground(c, sendWhatsappCheck(c.env, db, session, u.id, new URL(c.req.url).origin));
    return c.json({ status: "requested" });
  }
  const { status } = await enrol(c, session, u, picks);
  if (asked) await settleRequest(db, session.id, u.id);
  return c.json({ status });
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
