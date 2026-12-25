import { eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { partnerIn, teamOf } from "../../shared/teamNight";
import { swapInRound } from "../../shared/swap";
import type { MatchRow, RoundRow } from "../../shared/types";
import { matches, rounds, scoreAudit, sessionPlayers } from "../db/schema";
import { loadPlayers, loadSession, loadTracks } from "../lib/detail";
import type { DB, SessionRow } from "../lib/detail";
import { nextFun } from "../lib/finals";
import type { NightEmailKind } from "../lib/nightEmails";
import { carriedKey, emailPartners, isIn, leaveTeams, loadRoster, makeTeams, matchAndTell } from "../lib/teams";
import type { RosterRow } from "../lib/teams";
import { asInt, newId, now } from "../lib/util";
import { inBackground } from "./context";
import type { ApiCtx } from "./context";
import { canManage } from "./sessions";

// Team nights: asking someone to be your partner, the organizer matching
// everyone who's alone, and what happens when a player in a team is missing.
export const partnerRoutes = new Hono<ApiCtx>();

const namesOf = async (db: DB, sessionId: string) => new Map((await loadPlayers(db, sessionId)).map((p) => [p.id, p.name]));

/** Two players become a team, and everyone it concerns hears about it. `tell` is who gets the "you're a team" email. */
export async function teamUp(c: Context<ApiCtx>, session: SessionRow, roster: RosterRow[], a: string, b: string, tell: string[]): Promise<void> {
  const db = c.get("db");
  const { declined } = await makeTeams(db, roster, [[a, b]], await namesOf(db, session.id));
  const asked = new Map(roster.map((p) => [p.id, p.askedId ?? undefined]));
  const mail = (kind: NightEmailKind, ids: string[], other: (id: string) => string | undefined) => inBackground(c, emailPartners(c.env, db, session.id, kind, ids, other));
  mail("partner_yes", tell, (id) => (id === a ? b : a));
  mail("partner_no", declined, (id) => asked.get(id));
}

/** The player behind a partner link, on this night's roster. */
export const inviterOf = (roster: RosterRow[], code: unknown): RosterRow | undefined =>
  typeof code === "string" && code ? roster.find((p) => p.partnerCode === code && p.status !== "dropped") : undefined;

partnerRoutes.post("/sessions/:id/partner", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!session.fixedTeams) return c.json({ error: "Partners change every game on this night" }, 400);
  if (session.status !== "open") return c.json({ error: "Ask the organizer to change teams now" }, 400);
  const roster = await loadRoster(db, session.id);
  const me = roster.find((p) => p.userId === u.id && p.status !== "dropped");
  if (!me) return c.json({ error: "Sign up for the night first" }, 400);
  const body = await c.req.json().catch(() => ({}));
  const other = roster.find((p) => p.id === body.playerId && p.id !== me.id && p.status !== "dropped");
  const set = (changes: Partial<RosterRow>, id = me.id) => db.update(sessionPlayers).set(changes).where(eq(sessionPlayers.id, id));
  const mine = partnerIn(roster as RosterRow[], me);
  const taken = () => c.json({ error: "They just found a partner. Ask someone else." }, 409);

  switch (body.action) {
    case "ask": {
      if (mine) return c.json({ error: "You already have a partner" }, 400);
      if (!other) return c.json({ error: "They're not on this night any more" }, 404);
      if (partnerIn(roster, other)) return taken();
      if (other.askedId === me.id) {
        await teamUp(c, session, roster, me.id, other.id, [other.id]); // they asked first: that's two yeses
        break;
      }
      await set({ askedId: other.id, partnerNews: null, matchMe: false });
      if (me.askedId !== other.id) inBackground(c, emailPartners(c.env, db, session.id, "partner_asked", [other.id], () => me.id));
      break;
    }
    case "take_back":
      await set({ askedId: null });
      break;
    case "yes":
      if (mine) return c.json({ error: "You already have a partner" }, 400);
      if (!other || other.askedId !== me.id) return c.json({ error: "They took it back" }, 409);
      if (partnerIn(roster, other)) return taken();
      await teamUp(c, session, roster, other.id, me.id, [other.id]);
      break;
    case "no":
      if (other?.askedId !== me.id) break;
      await set({ askedId: null, partnerNews: `declined|${(u.firstName || u.name).split(" ")[0]}` }, other!.id);
      inBackground(c, emailPartners(c.env, db, session.id, "partner_no", [other!.id], () => me.id));
      break;
    case "match_me":
      await set({ matchMe: body.on !== false, askedId: null, partnerNews: null });
      break;
    case "solo_ok":
      await set({ soloOk: body.on !== false });
      break;
    case "leave_partner": {
      const { left } = await leaveTeams(db, roster, [me.id], { names: await namesOf(db, session.id) });
      inBackground(c, emailPartners(c.env, db, session.id, "partner_no", left, () => me.id));
      break;
    }
    case "accept_link": {
      const from = inviterOf(roster, body.code);
      if (!from || from.id === me.id) return c.json({ error: "That partner link doesn't work any more" }, 404);
      if (partnerIn(roster, from)) return taken();
      await teamUp(c, session, roster, from.id, me.id, [from.id]);
      break;
    }
    default:
      return c.json({ error: "Unknown action" }, 400);
  }
  return c.json({ ok: true });
});

/** The organizer: match everyone who's still alone, now. */
partnerRoutes.post("/sessions/:id/teams/match", async (c) => {
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!(await canManage(db, session, c.get("user")))) return c.json({ error: "Organizers only" }, 403);
  if (!session.fixedTeams) return c.json({ error: "Partners change every game on this night" }, 400);
  if (["complete", "cancelled"].includes(session.status)) return c.json({ error: "This session is over" }, 400);
  const teams = await matchAndTell(c.env, db, session, (w) => inBackground(c, w));
  return c.json({ ok: true, teams });
});

/** "Next game" on a court the finals don't use. */
partnerRoutes.post("/sessions/:id/finals/next", async (c) => {
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!(await canManage(db, session, c.get("user")))) return c.json({ error: "Organizers only" }, 403);
  const court = asInt((await c.req.json().catch(() => ({}))).court) ?? 0;
  if (session.status !== "active" || !session.fixedTeams || !session.finals) return c.json({ error: "The finals aren't on" }, 400);
  if (court < 2 || court > session.courts) return c.json({ error: "Pick a court the finals don't use" }, 400);
  if (!(await nextFun(db, session, court))) return c.json({ error: "Not enough free teams for another game" }, 400);
  return c.json({ ok: true });
});

const slotsOf = (m: MatchRow): [string, string, string, string] => [m.a[0], m.a[1], m.b[0], m.b[1]];

/** What a team night's game says about its sides once its four are `slots`: a side that didn't change keeps what it had. */
export function sidesAfter(roster: RosterRow[], m: MatchRow, slots: readonly [string, string, string, string]) {
  const same = (x: readonly string[], y: readonly string[]) => x.every((id) => y.includes(id));
  const [a, b] = [[slots[0], slots[1]], [slots[2], slots[3]]] as [string, string][];
  const fillIns = (m.fillIns ?? []).filter((id) => (same(a, m.a) && a.includes(id)) || (same(b, m.b) && b.includes(id)));
  return {
    teamA: same(a, m.a) ? (m.teamA ?? null) : carriedKey(roster, a),
    teamB: same(b, m.b) ? (m.teamB ?? null) : carriedKey(roster, b),
    fillIn: fillIns.join(",") || null,
  };
}

/**
 * One player of a team is missing. Someone plays in their place: for this game
 * only (it counts for the team, and the missing player is back the round
 * after), or for the rest of the night, when the team keeps its points and the
 * missing player is out.
 */
partnerRoutes.post("/sessions/:id/sub", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!u || !(await canManage(db, session, u))) return c.json({ error: "Organizers only" }, 403);
  if (session.status !== "active" || !session.fixedTeams) return c.json({ error: "Only on a team night that's on" }, 400);
  const body = await c.req.json().catch(() => ({}));
  const roster = await loadRoster(db, session.id);
  const { main, finals } = await loadTracks(db, session.id);
  const live = [...main.slice(-2), ...finals].filter((r) => !r.complete);
  const round = live.find((r) => r.id === body.roundId);
  const waiting = (r: RoundRow, id: string) => r.matches.find((m) => slotsOf(m).includes(id) && m.scoreA == null && m.status === "pending");
  const out = roster.find((p) => p.id === body.out);
  const inn = roster.find((p) => p.id === body.in);
  const game = round && out ? waiting(round, out.id) : undefined;
  if (!round || !out || !game) return c.json({ error: "That game can't change any more" }, 400);
  if (!inn || inn.status === "dropped") return c.json({ error: "That player isn't playing tonight" }, 400);
  if (round.matches.some((m) => slotsOf(m).includes(inn.id))) return c.json({ error: "They already have a game this round" }, 400);
  const side = game.a.includes(out.id) ? "a" : "b";
  const mate = game[side].find((id) => id !== out.id)!;
  const key = teamOf(game, side);
  const arrive = isIn(inn) && inn.status === "checked_in" ? {} : { status: "checked_in", checkedInAt: now() };

  const place = async (r: RoundRow, m: MatchRow, extra: { fillIn?: string }) => {
    const result = swapInRound([{ id: m.id, slots: slotsOf(m), scored: false }], r.byes, out.id, inn.id);
    if ("error" in result) return;
    const [a1, a2, b1, b2] = result.matches[0].slots;
    const team = m.a.includes(out.id) ? { teamA: key } : { teamB: key };
    const fillIn = [...(m.fillIns ?? []).filter((id) => id !== out.id), ...(extra.fillIn ? [extra.fillIn] : [])].join(",") || null;
    await db.update(matches).set({ a1, a2, b1, b2, ...team, fillIn }).where(eq(matches.id, m.id));
    const byes = extra.fillIn ? result.byes : result.byes.filter((id) => id !== out.id);
    if (r.track !== "finals") await db.update(rounds).set({ byesJson: JSON.stringify(byes) }).where(eq(rounds.id, r.id));
    await db.insert(scoreAudit).values({ id: newId(), sessionId: session.id, matchId: m.id, actorUserId: u.id, action: `swap:${out.id}>${inn.id}`, scoreA: null, scoreB: null, createdAt: now() });
  };

  if (body.rest === true) {
    if (partnerIn(roster, inn)) return c.json({ error: "They already have a team. They can fill in for this game only." }, 400);
    await leaveTeams(db, roster, [out.id], { keep: true });
    await db.update(sessionPlayers).set({ status: "dropped", checkedInAt: null, awayRound: null }).where(eq(sessionPlayers.id, out.id));
    await db.update(sessionPlayers).set({ teamKey: key }).where(eq(sessionPlayers.id, mate));
    await db.update(sessionPlayers).set({ ...arrive, awayRound: null }).where(eq(sessionPlayers.id, inn.id));
    await makeTeams(db, await loadRoster(db, session.id), [[mate, inn.id]]);
    // Every game they were down for, not just this one.
    for (const r of live) {
      const m = waiting(r, out.id);
      if (m) await place(r, m, {});
      else if (r.byes.includes(out.id)) await db.update(rounds).set({ byesJson: JSON.stringify([...new Set(r.byes.map((id) => (id === out.id ? inn.id : id)))]) }).where(eq(rounds.id, r.id));
    }
    return c.json({ ok: true });
  }
  await place(round, game, { fillIn: inn.id });
  await db.update(sessionPlayers).set({ ...arrive, sub: false }).where(inArray(sessionPlayers.id, [inn.id]));
  if (round.track !== "finals") await db.update(sessionPlayers).set({ awayRound: round.number }).where(eq(sessionPlayers.id, out.id));
  return c.json({ ok: true });
});
