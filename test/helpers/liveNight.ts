// Simulates a live night on the clock, the way the worker deals it:
// round 1 at Start, round 2 after round 1's first score, and from then on the
// round after next is dealt the moment the round before the one in play is fully scored.
// Games start when their court and all four players are free.
import type { EngineContext, RoundPlan } from "../../src/shared/formats/types";
import { mulberry32 } from "../../src/shared/formats/types";
import { buildHistory, creditAbsences } from "../../src/shared/history";
import { computeStandings, rankForCourts } from "../../src/shared/standings";
import { courtsWhenDealtAhead } from "../../src/worker/lib/engine";
import type { MatchRow, RoundRow } from "../../src/shared/types";

export interface LiveGame { round: number; court: number; four: string[]; start?: number; end?: number }

export function liveNight(
  planner: (ctx: EngineContext) => RoundPlan,
  o: { players: string[]; courts: number; rounds: number; seed: number; genders?: Record<string, "woman" | "man">; mixedPairs?: boolean; minutes?: [number, number]; away?: Record<string, number[]> },
) {
  const rng = mulberry32(o.seed);
  const t = mulberry32(o.seed ^ 0xbeef);
  const [lo, hi] = o.minutes ?? [9, 18];
  const rounds: RoundRow[] = [];
  const games: (LiveGame & { m: MatchRow })[] = [];
  let clock = 0;
  const deal = () => {
    if (rounds.length >= o.rounds) return;
    const latest = rounds.at(-1);
    const finishing = latest ? latest.matches.filter((m) => m.status !== "confirmed") : [];
    const ranked = rankForCourts(computeStandings(o.players.map((id) => ({ id, name: id })), rounds)).filter((r) => r.played > 0);
    const n0 = rounds.length + 1;
    const here = o.players.filter((p) => !(o.away?.[p] ?? []).includes(n0));
    const ctx: EngineContext = {
      players: here,
      courts: o.courts,
      roundNumber: rounds.length + 1,
      ...creditAbsences(buildHistory(rounds), rounds, here),
      standings: ranked.map((r) => ({ playerId: r.playerId, points: r.points, diff: r.diff, played: r.played })),
      genders: o.genders,
      mixedPairs: o.mixedPairs,
      groupByLevel: false,
      busy: finishing.length ? finishing.flatMap((m) => [...m.a, ...m.b]) : undefined,
      rng,
    };
    const plan = planner(ctx);
    let planned = plan.matches;
    if (latest && finishing.length) planned = courtsWhenDealtAhead(planned, latest.matches, o.courts);
    const n = rounds.length + 1;
    const r: RoundRow = { id: `r${n}`, number: n, createdAt: clock, byes: plan.byes, complete: false, matches: [] };
    for (const p of planned) {
      const m: MatchRow = { id: `r${n}c${p.court}`, roundId: r.id, court: p.court, a: p.a, b: p.b, scoreA: null, scoreB: null, status: "pending", submittedBy: null };
      r.matches.push(m);
      games.push({ round: n, court: p.court, four: [...p.a, ...p.b], m });
    }
    rounds.push(r);
  };
  const afterScore = () => {
    const latest = rounds.at(-1)!;
    const before = rounds.at(-2);
    if (!before && !latest.matches.some((m) => m.status === "confirmed")) return;
    if (before && !before.complete) return; // (re-courting ignored)
    deal();
  };
  deal();
  for (let guard = 0; guard < 10000; guard++) {
    // Start every game that can start, oldest round first.
    for (const g of games) {
      if (g.start != null) continue;
      const courtBusy = games.some((x) => x !== g && x.court === g.court && x.start != null && x.end! > clock) ||
        games.some((x) => x !== g && x.court === g.court && x.start == null && x.round < g.round);
      const playerBusy = games.some((x) => x !== g && x.four.some((p) => g.four.includes(p)) && (x.start == null ? x.round < g.round : x.end! > clock));
      if (!courtBusy && !playerBusy) { g.start = clock; g.end = clock + lo + t() * (hi - lo); }
    }
    const next = games.filter((g) => g.start != null && g.m.status !== "confirmed").sort((a, b) => a.end! - b.end!)[0];
    if (!next) break;
    clock = next.end!;
    next.m.status = "confirmed"; next.m.scoreA = Math.floor(t() * 17); next.m.scoreB = 16 - next.m.scoreA; next.m.confirmedAt = clock;
    for (const r of rounds) r.complete = r.matches.every((m) => m.status === "confirmed");
    afterScore();
  }
  return { games, rounds };
}

/** Per player: games, and the rests between them (minutes). */
export function rests(games: LiveGame[], players: string[]) {
  const out: Record<string, { games: number; rests: number[]; rounds: number[] }> = {};
  for (const p of players) {
    const mine = games.filter((g) => g.four.includes(p) && g.start != null).sort((a, b) => a.start! - b.start!);
    out[p] = { games: mine.length, rounds: mine.map((g) => g.round), rests: mine.slice(1).map((g, i) => g.start! - mine[i].end!) };
  }
  return out;
}
