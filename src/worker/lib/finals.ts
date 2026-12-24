import { and, eq, inArray } from "drizzle-orm";
import { computeTeamStandings, teamKeyOf } from "../../shared/standings";
import { FINALS_TRACK_BASE, FUN_TRACK_BASE, finalPlaces, finalsBoard, ladderRounds, nextFunGame, normalizeTeamFinals, outcomeOf, partnerIn, teamOf, withPlaces } from "../../shared/teamNight";
import type { FinalPlace } from "../../shared/teamNight";
import type { MatchRow, PlayerRow, RoundRow, StandingRow } from "../../shared/types";
import { gameSessions, matches, rounds } from "../db/schema";
import { loadPlayers, loadTracks } from "./detail";
import type { DB, SessionRow, Tracks } from "./detail";
import { newId, now } from "./util";

// A team night's finals. The ladder stops after its last round; the organizer
// taps to start. Semifinals are 1 v 4 and 2 v 3, then the final on the first
// court and third place on the second. The other courts play for fun.

interface Side {
  key: string;
  ids: [string, string];
}

/** The team table of a night, points a game when it has finals, with the finals' places on top once they're played. */
export function teamTable(session: Pick<SessionRow, "teamFinals">, players: PlayerRow[], tracks: Pick<Tracks, "main" | "finals">): { rows: StandingRow[]; places: FinalPlace[] | null } {
  const finals = normalizeTeamFinals(session.teamFinals);
  const table = computeTeamStandings(players, tracks.main, { perGame: finals > 0 });
  const places = finals > 0 ? finalPlaces(finals, tracks.finals, table) : null;
  return { rows: withPlaces(table, places), places };
}

export const ladderLength = (session: SessionRow): number | null =>
  session.fixedTeams ? ladderRounds({ teamFinals: normalizeTeamFinals(session.teamFinals), durationMin: session.durationMin, pointsPerMatch: session.pointsPerMatch }) : null;

/** The ladder stops here: the finals are on, or its last round has been dealt. */
export function ladderDone(session: SessionRow, lastRound: number): boolean {
  if (!session.fixedTeams || normalizeTeamFinals(session.teamFinals) === 0) return false;
  const last = ladderLength(session);
  return session.finals || (last != null && lastRound >= last);
}

async function addRound(db: DB, sessionId: string, track: "finals" | "fun", number: number, games: { court: number; a: Side; b: Side }[]): Promise<void> {
  const roundId = newId();
  await db.batch([
    db.insert(rounds).values({ id: roundId, sessionId, number, byesJson: "[]", track, createdAt: now() }),
    db.insert(matches).values(
      games.map((g) => ({
        id: newId(),
        sessionId,
        roundId,
        court: g.court,
        a1: g.a.ids[0],
        a2: g.a.ids[1],
        b1: g.b.ids[0],
        b2: g.b.ids[1],
        teamA: g.a.key,
        teamB: g.b.key,
        status: "pending" as const,
      })),
    ),
  ]);
}

/** Teams who are both here, best first. */
function teamsHere(players: PlayerRow[], table: StandingRow[]): Side[] {
  const here = players.filter((p) => p.status === "checked_in");
  const sides: Side[] = [];
  for (const row of table) {
    const p = here.find((x) => {
      const q = partnerIn(players, x);
      return q?.status === "checked_in" && teamKeyOf(x, q) === row.playerId;
    });
    if (p) sides.push({ key: row.playerId, ids: [p.id, p.partnerId!] });
  }
  return sides;
}

export async function startFinals(db: DB, session: SessionRow): Promise<string | null> {
  const size = normalizeTeamFinals(session.teamFinals);
  if (!session.fixedTeams || size === 0) return "This night has no team finals";
  if (session.finals) return null;
  const players = await loadPlayers(db, session.id);
  const { main } = await loadTracks(db, session.id);
  const open = main.filter((r) => !r.complete);
  const started = open.find((r) => r.matches.some((m) => m.scoreA != null));
  if (started) return `Enter all of round ${started.number}'s scores first`;
  const played = main.filter((r) => r.complete);
  if (played.length === 0) return "Play a round first";
  const table = computeTeamStandings(players, played, { perGame: true });
  const seeds = teamsHere(players, table).slice(0, size);
  if (seeds.length < size) return `The finals need ${size} full teams here`;
  // A round dealt but not played gives way to the finals.
  if (open.length > 0) await db.delete(rounds).where(inArray(rounds.id, open.map((r) => r.id)));
  const [one, two, three, four] = seeds;
  const second = session.courts > 1 ? 2 : 1;
  await addRound(
    db,
    session.id,
    "finals",
    FINALS_TRACK_BASE + 1,
    size === 4
      ? [
          { court: 1, a: one, b: four },
          { court: second, a: two, b: three },
        ]
      : [{ court: 1, a: one, b: two }],
  );
  await db.update(gameSessions).set({ finals: true, updatedAt: now() }).where(eq(gameSessions.id, session.id));
  for (let court = size === 4 ? 3 : 2; court <= session.courts; court++) await nextFun(db, { ...session, finals: true }, court);
  return null;
}

/** Back to the ladder: the finals and everything on them go. */
export async function stopFinals(db: DB, session: SessionRow): Promise<void> {
  await db.delete(rounds).where(and(eq(rounds.sessionId, session.id), inArray(rounds.track, ["finals", "fun"])));
  await db.update(gameSessions).set({ finals: false, updatedAt: now() }).where(eq(gameSessions.id, session.id));
}

const sideOf = (m: MatchRow, side: "a" | "b"): Side => ({ key: teamOf(m, side), ids: m[side] });

/** After a score in the finals: both semifinals decided means the final and third place are on. */
export async function keepFinals(db: DB, session: SessionRow): Promise<void> {
  if (normalizeTeamFinals(session.teamFinals) !== 4) return;
  const { finals } = await loadTracks(db, session.id);
  const { semis, final, third } = finalsBoard(4, finals);
  const [x, y] = semis.map(outcomeOf);
  const second = session.courts > 1 ? 2 : 1;
  if (!x || !y) return;
  const games = [
    { court: 1, a: sideOf(semis[0], x.won), b: sideOf(semis[1], y.won) },
    { court: second, a: sideOf(semis[0], x.lost), b: sideOf(semis[1], y.lost) },
  ];
  if (!final) {
    try {
      await addRound(db, session.id, "finals", FINALS_TRACK_BASE + 2, games);
    } catch {
      // Two scores landing together both make the final: one wins.
    }
    return;
  }
  // A semifinal score was corrected: the games after it change too, unless they've been played.
  if (final.scoreA != null || third?.scoreA != null) return;
  for (const [i, m] of [final, third].entries()) {
    if (!m) continue;
    const { a, b } = games[i];
    if (teamOf(m, "a") === a.key && teamOf(m, "b") === b.key) continue;
    await db.update(matches).set({ a1: a.ids[0], a2: a.ids[1], b1: b.ids[0], b2: b.ids[1], teamA: a.key, teamB: b.key }).where(eq(matches.id, m.id));
  }
}

/** "Next game" on a court the finals don't use: the game there is done, and two more teams come on. No score. */
export async function nextFun(db: DB, session: SessionRow, court: number): Promise<boolean> {
  const players = await loadPlayers(db, session.id);
  const { main, finals, fun } = await loadTracks(db, session.id);
  const on = fun.flatMap((r) => r.matches).filter((m) => m.status === "pending");
  const done = on.filter((m) => m.court === court);
  if (done.length > 0) await db.update(matches).set({ status: "skipped" }).where(inArray(matches.id, done.map((m) => m.id)));
  const inFinals = new Set(finals.flatMap((r) => r.matches).flatMap((m) => [teamOf(m, "a"), teamOf(m, "b")]));
  const elsewhere = new Set(on.filter((m) => m.court !== court).flatMap((m) => [teamOf(m, "a"), teamOf(m, "b")]));
  const teams = teamsHere(players, computeTeamStandings(players, main, { perGame: true })).filter((t) => !inFinals.has(t.key) && !elsewhere.has(t.key));
  const pair = nextFunGame(teams.map((t) => t.key), fun);
  if (!pair) return false;
  const [a, b] = pair.map((key) => teams.find((t) => t.key === key)!);
  const last = fun[fun.length - 1]?.number ?? 0;
  await addRound(db, session.id, "fun", FUN_TRACK_BASE + last + 1, [{ court, a, b }]);
  return true;
}

/** Finishing the night: finals and games for fun that nobody scored are dropped. */
export async function dropUnplayedFinals(db: DB, sessionId: string): Promise<void> {
  const { finals, fun } = await loadTracks(db, sessionId);
  const empty = (r: RoundRow) => r.matches.every((m) => m.status === "pending" && m.scoreA == null);
  const gone = [...finals, ...fun].filter(empty).map((r) => r.id);
  if (gone.length > 0) await db.delete(rounds).where(inArray(rounds.id, gone));
  // A final played without its third place game: that one goes, the final stays.
  const left = finals.filter((r) => !empty(r)).flatMap((r) => r.matches.filter((m) => m.status === "pending" && m.scoreA == null)).map((m) => m.id);
  if (left.length > 0) await db.delete(matches).where(inArray(matches.id, left));
}
