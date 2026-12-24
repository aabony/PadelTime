// Team nights ("Keep teams together"): one partner all night. Who's a team, who
// is still alone, who goes in off the waitlist, and the finals. Everything here
// is plain data in, plain data out; the Worker and the screens both read it.
import type { MatchRow, PlayerRow, RoundRow, StandingRow } from "./types";
import { pairKey } from "./formats/types";
import { estimateRounds } from "./timing";

/** How many teams play the finals after the ladder rounds. */
export type TeamFinals = 0 | 2 | 4;

export const normalizeTeamFinals = (v: unknown): TeamFinals => (v === 2 || v === 4 ? v : 0);

/** The finals and the games for fun next to them are their own sequences, numbered from here so they never meet the ladder's rounds. */
export const FINALS_TRACK_BASE = 2000;
export const FUN_TRACK_BASE = 3000;

/** Rounds the finals take: semifinals and the final, or just the final. */
export const finalsRounds = (finals: TeamFinals): number => (finals === 4 ? 2 : finals === 2 ? 1 : 0);

/** Ladder rounds before the finals, from the court time. Null: no finals, or no court time to count from. */
export function ladderRounds(s: { teamFinals: TeamFinals; durationMin: number | null; pointsPerMatch: number }): number | null {
  const all = estimateRounds(s.durationMin, s.pointsPerMatch);
  return s.teamFinals === 0 || all == null ? null : Math.max(1, all - finalsRounds(s.teamFinals));
}

/** Games each team gets before the finals on a full night: "3", or "2 to 3" when it doesn't come out even. */
export function gamesEach(s: { teamFinals: TeamFinals; durationMin: number | null; pointsPerMatch: number; maxPlayers: number; courts: number }): string | null {
  const rounds = ladderRounds(s) ?? estimateRounds(s.durationMin, s.pointsPerMatch);
  const teams = Math.floor(s.maxPlayers / 2);
  if (rounds == null || teams < 2) return null;
  const each = (rounds * Math.min(s.courts, Math.floor(teams / 2)) * 2) / teams;
  const low = Math.floor(each);
  return Number.isInteger(each) ? `${each}` : `${Math.max(1, low)} to ${low + 1}`;
}

// ---------------------------------------------------------------------------
// Who's with whom

type Member = Pick<PlayerRow, "id" | "joinedAt" | "partnerId"> & { status: string };

export const isIn = (p: { status: string }): boolean => p.status === "confirmed" || p.status === "checked_in";

/** The partner, when both rows point at each other and neither has left. */
export function partnerIn<T extends Member>(players: T[], p: T): T | undefined {
  const q = p.partnerId ? players.find((x) => x.id === p.partnerId) : undefined;
  return q && q.partnerId === p.id && q.status !== "dropped" && p.status !== "dropped" ? q : undefined;
}

/** Has a spot, and nobody to play with who has one too. First sign-ups first. */
export function singles<T extends Member>(players: T[]): T[] {
  return players
    .filter((p) => {
      if (!isIn(p)) return false;
      const q = partnerIn(players, p);
      return !q || !isIn(q);
    })
    .sort((a, b) => a.joinedAt - b.joinedAt);
}

/** Teams with both players in, by who signed up first. */
export function teamsIn<T extends Member>(players: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (const p of [...players].sort((a, b) => a.joinedAt - b.joinedAt)) {
    const q = isIn(p) ? partnerIn(players, p) : undefined;
    if (q && isIn(q) && !out.some(([a]) => a.id === q.id)) out.push([p, q]);
  }
  return out;
}

/** The waitlist in line: a pair is one place, where the first of the two signed up. */
export function waitingUnits<T extends Member>(players: T[]): T[][] {
  const line = players.filter((p) => p.status === "waitlist").sort((a, b) => a.joinedAt - b.joinedAt);
  const out: T[][] = [];
  const seen = new Set<string>();
  for (const p of line) {
    if (seen.has(p.id)) continue;
    const q = partnerIn(players, p);
    const unit = q?.status === "waitlist" ? [p, q] : [p];
    for (const x of unit) seen.add(x.id);
    out.push(unit);
  }
  return out;
}

/**
 * Who comes off the waitlist. A pair goes in together when two spots are open;
 * a single spot goes to the next person who signed up alone, and the pair keeps
 * its place. Someone in a pair who said they'd play with someone else too can
 * take a single spot (`splits` lists them: they no longer have their partner).
 */
export function promotableTeams<T extends Member & { soloOk?: boolean }>(players: T[], maxPlayers: number): { ids: string[]; splits: string[] } {
  let spots = maxPlayers - players.filter(isIn).length;
  const ids: string[] = [];
  const splits: string[] = [];
  for (const unit of waitingUnits(players)) {
    if (spots <= 0) break;
    if (unit.length <= spots) {
      ids.push(...unit.map((p) => p.id));
      spots -= unit.length;
      continue;
    }
    const solo = unit.find((p) => p.soloOk);
    if (!solo) continue;
    ids.push(solo.id);
    splits.push(solo.id);
    spots--;
  }
  return { ids, splits };
}

/** Minutes a zone is ahead of UTC at a moment. */
function offsetAt(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(new Date(ms));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return Math.round((Date.UTC(n("year"), n("month") - 1, n("day"), n("hour"), n("minute")) - Math.floor(ms / 60000) * 60000) / 60000);
}

const HOUR = 60 * 60 * 1000;

/** When whoever is still alone gets matched: noon on the day, or three hours before a night that starts early. */
export function matchDeadline(startsAt: number | null, timeZone: string): number | null {
  if (startsAt == null) return null;
  let offset: number;
  try {
    offset = offsetAt(startsAt, timeZone);
  } catch {
    offset = offsetAt(startsAt, "America/New_York"); // an unknown zone in the settings
  }
  const local = startsAt + offset * 60000;
  const noon = Math.floor(local / (24 * HOUR)) * 24 * HOUR + 12 * HOUR - offset * 60000;
  return Math.min(noon, startsAt - 3 * HOUR);
}

// ---------------------------------------------------------------------------
// The finals

/** Which team a side of a game plays for. */
export const teamOf = (m: MatchRow, side: "a" | "b"): string => (side === "a" ? m.teamA : m.teamB) ?? pairKey(...m[side]);

/** The team that won a scored game, and the one that didn't. */
export function outcomeOf(m: MatchRow | undefined): { won: "a" | "b"; lost: "a" | "b" } | null {
  if (!m || m.status !== "confirmed" || m.scoreA == null || m.scoreB == null || m.scoreA === m.scoreB) return null;
  return m.scoreA > m.scoreB ? { won: "a", lost: "b" } : { won: "b", lost: "a" };
}

export interface FinalsBoard {
  /** Seeds 1 v 4, then 2 v 3. Empty when only a final is played. */
  semis: MatchRow[];
  final?: MatchRow;
  third?: MatchRow;
}

/** Semifinals are the first finals round of a top-4 finish; the last round holds the final, then third place. */
export function finalsBoard(finals: TeamFinals, rounds: RoundRow[]): FinalsBoard {
  const inOrder = [...rounds].sort((a, b) => a.number - b.number);
  // Games are told apart by the order they were dealt in, not by court: with one court they share it.
  const last = finals === 4 ? inOrder[1] : inOrder[0];
  return { semis: finals === 4 ? (inOrder[0]?.matches ?? []) : [], final: last?.matches[0], third: last?.matches[1] };
}

export interface FinalPlace {
  /** The team's key in the standings. */
  key: string;
  place: number;
  how: string;
}

/** Places 1 to 4 (or 1 and 2) once the final has a score; null before that, when the points table is all there is. */
export function finalPlaces(finals: TeamFinals, rounds: RoundRow[], standings: Pick<StandingRow, "playerId">[]): FinalPlace[] | null {
  const { final, third, semis } = finalsBoard(finals, rounds);
  const f = outcomeOf(final);
  if (!final || !f) return null;
  const out: FinalPlace[] = [
    { key: teamOf(final, f.won), place: 1, how: "Won the final" },
    { key: teamOf(final, f.lost), place: 2, how: "Lost the final" },
  ];
  const t = outcomeOf(third);
  if (third && t) {
    out.push({ key: teamOf(third, t.won), place: 3, how: "Won third place" }, { key: teamOf(third, t.lost), place: 4, how: "Lost the third place game" });
  } else {
    // Third place wasn't played: the two who lost their semifinal, higher on the table first.
    const rank = (key: string) => standings.findIndex((r) => r.playerId === key);
    const lost = semis.flatMap((m) => {
      const o = outcomeOf(m);
      return o ? [teamOf(m, o.lost)] : [];
    });
    lost.sort((a, b) => rank(a) - rank(b)).forEach((key, i) => out.push({ key, place: 3 + i, how: "Lost their semifinal" }));
  }
  return out;
}

/** The table with the finals' places on top; everyone else follows in points order. */
export function withPlaces(standings: StandingRow[], places: FinalPlace[] | null): StandingRow[] {
  if (!places) return standings;
  const top = places.flatMap((p) => standings.filter((r) => r.playerId === p.key));
  return [...top.map((r) => ({ ...r, ranked: true })), ...standings.filter((r) => !top.includes(r))];
}

/**
 * The next game for fun on a court the finals don't use: of the teams that are
 * free, the two who've had the fewest such games, higher on the table first.
 */
export function nextFunGame(teams: string[], played: RoundRow[]): [string, string] | null {
  const games = new Map<string, number>();
  for (const r of played) for (const m of r.matches) for (const k of [teamOf(m, "a"), teamOf(m, "b")]) games.set(k, (games.get(k) ?? 0) + 1);
  const next = teams.map((key, i) => ({ key, i, n: games.get(key) ?? 0 })).sort((a, b) => a.n - b.n || a.i - b.i);
  return next.length >= 2 ? [next[0].key, next[1].key] : null;
}

// ---------------------------------------------------------------------------
// Someone is missing

export interface SubChoices {
  /** Alone on the roster: first subs first, then whoever signed up first. */
  subs: PlayerRow[];
  /** First in line on the waitlist. */
  waitlist: PlayerRow | null;
  /** Sitting this round out: fewest games, then longest since their last. */
  sitting: PlayerRow | null;
}

/** Who could play in a missing player's place in this round. `busy` are on a court now, or down for this round. */
export function subChoices(o: { players: PlayerRow[]; missing: string; round: RoundRow; rounds: RoundRow[]; busy: Set<string> }): SubChoices {
  const { players, missing, round, rounds, busy } = o;
  const partner = players.find((p) => p.id === missing)?.partnerId;
  const free = (p: PlayerRow) => p.id !== missing && p.id !== partner && !busy.has(p.id);
  const playing = new Set(round.matches.flatMap((m) => [...m.a, ...m.b]));
  const games = (id: string) => rounds.filter((r) => r.matches.some((m) => m.a.includes(id) || m.b.includes(id))).length;
  const last = (id: string) => Math.max(0, ...rounds.filter((r) => r.matches.some((m) => m.a.includes(id) || m.b.includes(id))).map((r) => r.number));
  const alone = singles(players).filter((p) => !partnerIn(players, p) && free(p));
  const sitting = players
    .filter((p) => p.status === "checked_in" && free(p) && !playing.has(p.id) && partnerIn(players, p))
    .sort((a, b) => games(a.id) - games(b.id) || last(a.id) - last(b.id) || a.joinedAt - b.joinedAt);
  return {
    subs: alone.sort((a, b) => Number(b.sub) - Number(a.sub) || a.joinedAt - b.joinedAt),
    waitlist: waitingUnits(players)[0]?.[0] ?? null,
    sitting: sitting[0] ?? null,
  };
}
