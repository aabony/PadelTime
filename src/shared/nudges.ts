import { BEGINNER_COURT, MIN_NEWBIES_FOR_COURT, MIN_PLAYERS_FOR_POOLS, poolOfMatch } from "./formats/pools";
import { BEGINNER, normalizeLevel } from "./levels";
import type { Nudge, RoundRow } from "./types";

// Move up / move down are the organizer's taps. These are the hints next to
// them: a newbie on a winning streak on the beginner court, a ladder player who
// hasn't won anything. Nothing here moves anyone.

export type { Nudge };

/** Straight wins on the beginner court that suggest a move up. */
export const UP_STREAK = 3;
/** Ladder games without a win that suggest a move down. */
export const DOWN_AFTER = 3;

export function computeNudges(
  players: { id: string; status: string; newbie?: boolean }[],
  rounds: RoundRow[],
  beginnerCourt = BEGINNER_COURT,
): Nudge[] {
  const results = new Map<string, { pool: "beginner" | "ladder"; won: boolean }[]>();
  for (const r of rounds) {
    for (const m of r.matches) {
      if (m.status !== "confirmed" || m.scoreA == null || m.scoreB == null) continue;
      const pool = poolOfMatch(r, m, beginnerCourt);
      for (const id of m.a) results.set(id, [...(results.get(id) ?? []), { pool, won: m.scoreA > m.scoreB }]);
      for (const id of m.b) results.set(id, [...(results.get(id) ?? []), { pool, won: m.scoreB > m.scoreA }]);
    }
  }
  const out: Nudge[] = [];
  for (const p of players) {
    if (p.status !== "checked_in") continue;
    const mine = results.get(p.id) ?? [];
    if (p.newbie) {
      const onCourt1 = mine.filter((x) => x.pool === "beginner");
      const streak = onCourt1.slice(-UP_STREAK);
      if (streak.length >= UP_STREAK && streak.every((x) => x.won)) {
        out.push({ playerId: p.id, kind: "up", reason: `${streak.length} straight wins on the beginner court` });
      }
    } else {
      const inLadder = mine.filter((x) => x.pool === "ladder");
      if (inLadder.length >= DOWN_AFTER && inLadder.every((x) => !x.won)) {
        out.push({ playerId: p.id, kind: "down", reason: `0 wins after ${inLadder.length} ladder games` });
      }
    }
  }
  return out;
}

/**
 * The beginner court's size against the rest of the night. Every court should
 * have about the same number of people waiting for it: with 21 here on 3
 * courts that's 7 each. Dec 10: 4 newbies played every single game on their
 * court while 17 shared the other two and 9 sat out every round.
 *
 * Short (2+ below its share, or under the 4 a game needs): the Beginners
 * (level, not tag) with the weakest ladder results so far are suggested to move
 * down. Crowded (2+ above): the newbies doing best on the beginner court are
 * suggested to move up. Nobody below Beginner level is ever pulled down, and
 * nothing moves until the organizer taps.
 */
export function balanceNudges(
  players: { id: string; status: string; newbie?: boolean; level?: number | null }[],
  rounds: RoundRow[],
  courts: number,
  beginnerCourt = BEGINNER_COURT,
): Nudge[] {
  const here = players.filter((p) => p.status === "checked_in");
  if (courts < 2 || here.length < MIN_PLAYERS_FOR_POOLS) return [];
  const newbies = here.filter((p) => p.newbie);
  const ladder = here.filter((p) => !p.newbie);
  const share = Math.max(Math.round(here.length / courts), MIN_NEWBIES_FOR_COURT);
  const perGame = pointsPerGame(rounds, beginnerCourt);
  const avg = (id: string, pool: "beginner" | "ladder") => {
    const r = perGame.get(`${pool}:${id}`);
    return r ? r.points / r.games : null;
  };
  const ladderCourts = courts - 1;
  const after = (n: number) => `${n} on the beginner court, ${here.length - n} sharing ${ladderCourts} other court${ladderCourts === 1 ? "" : "s"}`;

  if (newbies.length <= share - 2 || newbies.length < MIN_NEWBIES_FOR_COURT) {
    const want = share - newbies.length;
    // Weakest ladder results first; someone without a result yet goes after them.
    const pick = ladder
      .filter((p) => normalizeLevel(p.level) === BEGINNER)
      .sort((a, b) => (avg(a.id, "ladder") ?? Infinity) - (avg(b.id, "ladder") ?? Infinity))
      .slice(0, want);
    if (pick.length === 0 || newbies.length + pick.length < MIN_NEWBIES_FOR_COURT) return [];
    const reason = `Beginner court is short: ${newbies.length} there now, ${here.length - newbies.length} on ${ladderCourts} court${ladderCourts === 1 ? "" : "s"}. After: ${after(newbies.length + pick.length)}`;
    return pick.map((p) => ({ playerId: p.id, kind: "down" as const, reason, balance: true }));
  }
  if (newbies.length >= share + 2) {
    const want = newbies.length - share;
    const pick = [...newbies]
      .sort((a, b) => (avg(b.id, "beginner") ?? -Infinity) - (avg(a.id, "beginner") ?? -Infinity))
      .slice(0, want);
    const reason = `Beginner court is crowded: ${newbies.length} there now, ${here.length - newbies.length} on ${ladderCourts} court${ladderCourts === 1 ? "" : "s"}. After: ${after(newbies.length - pick.length)}`;
    return pick.map((p) => ({ playerId: p.id, kind: "up" as const, reason, balance: true }));
  }
  return [];
}

function pointsPerGame(rounds: RoundRow[], beginnerCourt: number): Map<string, { points: number; games: number }> {
  const out = new Map<string, { points: number; games: number }>();
  const add = (key: string, pts: number) => {
    const r = out.get(key) ?? { points: 0, games: 0 };
    out.set(key, { points: r.points + pts, games: r.games + 1 });
  };
  for (const r of rounds) {
    for (const m of r.matches) {
      if (m.status !== "confirmed" || m.scoreA == null || m.scoreB == null) continue;
      const pool = poolOfMatch(r, m, beginnerCourt);
      for (const id of m.a) add(`${pool}:${id}`, m.scoreA);
      for (const id of m.b) add(`${pool}:${id}`, m.scoreB);
    }
  }
  return out;
}

/** The night's hints: the size suggestion first (it's one decision), then per-player streaks not already in it. */
export function allNudges(
  players: { id: string; status: string; newbie?: boolean; level?: number | null }[],
  rounds: RoundRow[],
  courts: number,
  beginnerCourt = BEGINNER_COURT,
): Nudge[] {
  const balance = balanceNudges(players, rounds, courts, beginnerCourt);
  const inBalance = new Set(balance.map((n) => n.playerId));
  return [...balance, ...computeNudges(players, rounds, beginnerCourt).filter((n) => !inBalance.has(n.playerId))];
}
