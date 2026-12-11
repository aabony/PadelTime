import type { EngineContext, FormatStrategy, RoundPlan } from "./types";
import { pairKey } from "./types";
import { americano } from "./americano";
import type { MatchRow, RoundRow } from "../types";

// The beginner court.
//
// One court — the organizer picks which (the first one rented by default) —
// is set aside for the players the organizer has tagged as newbies. Everyone
// else — the ladder — plays the session's format on the remaining courts and
// never shares a court with a newbie unless the organizer moves someone across
// (the tag is the only thing that moves a player between pools).
//
// Two ways to run that court:
// - Games: the newbies rotate among themselves Americano-style (fresh partner
//   each game, sit-outs shared fairly) and keep their own table. Their games
//   are their own sequence — the "beginner track" — dealt one at a time as
//   each score comes in, so the court runs on its own clock and never holds up
//   the main rounds. It needs four newbies; with fewer the court is an
//   ordinary court and everyone plays one draw.
// - Coaching: the newbies train with a coach and aren't dealt any games.
//
// Either way the main rounds are dealt from the ladder alone, on the other
// courts.

/** The beginner court when a session hasn't chosen one: the first court. */
export const BEGINNER_COURT = 1;
/** Below this many checked-in players only one court fills anyway, so everyone plays as one pool. */
export const MIN_PLAYERS_FOR_POOLS = 8;
/** A game needs four: fewer newbies than this and the beginner court doesn't run. */
export const MIN_NEWBIES_FOR_COURT = 4;
/**
 * Beginner-track games are stored as rounds numbered from here up, so they
 * never collide with the main rounds' numbers (one unique index covers both).
 * Game n is stored as BEGINNER_TRACK_BASE + n.
 */
export const BEGINNER_TRACK_BASE = 1000;

export type Pool = "beginner" | "ladder";

/** Which court (1-based, internal numbering) is the beginner court on this session: the chosen one, kept within the courts it has. */
export function beginnerCourtOf(s: { beginnerCourtNo?: number | null; courts: number }): number {
  const n = s.beginnerCourtNo ?? BEGINNER_COURT;
  return Math.min(Math.max(Math.floor(n) || BEGINNER_COURT, 1), Math.max(s.courts, 1));
}

/** Whether the beginner court runs its own games tonight: the toggle, four newbies here, and enough players overall. */
export function poolsActive(o: {
  beginnerCourt: boolean;
  fixedTeams?: boolean;
  courts: number;
  eligible: number;
  newbies: number;
}): boolean {
  return o.beginnerCourt && !o.fixedTeams && o.courts >= 2 && o.newbies >= MIN_NEWBIES_FOR_COURT && o.eligible >= MIN_PLAYERS_FOR_POOLS;
}

/**
 * Whether the beginner court is a coached court tonight: the players tagged
 * Newbie train there with a coach and are left out of the draw; the tournament
 * runs on the other courts. Unlike the games court it needs no minimum — the
 * court is booked for the coach whoever turns up.
 */
export function coachedActive(o: { beginnerCourt: boolean; coached: boolean; fixedTeams?: boolean; courts: number }): boolean {
  return o.beginnerCourt && o.coached && !o.fixedTeams && o.courts >= 2;
}

export function poolOfCourt(court: number, beginnerCourt = BEGINNER_COURT): Pool {
  return court === beginnerCourt ? "beginner" : "ladder";
}

/**
 * Which pool a match counts for. Rounds say so themselves: a beginner-track
 * game is the beginners', a main round is the ladder's whatever its courts.
 * Rounds dealt before the tracks existed held both, split by court.
 */
export function poolOfMatch(round: Pick<RoundRow, "track">, match: Pick<MatchRow, "court">, beginnerCourt = BEGINNER_COURT): Pool {
  if (round.track === "beginner") return "beginner";
  if (round.track === "main") return "ladder";
  return poolOfCourt(match.court, beginnerCourt);
}

/** The rounds with only one pool's matches (what that pool's table and ranking are built from). */
export function poolRounds(rounds: RoundRow[], pool: Pool, beginnerCourt = BEGINNER_COURT): RoundRow[] {
  return rounds.map((r) => ({ ...r, matches: r.matches.filter((m) => poolOfMatch(r, m, beginnerCourt) === pool) }));
}

/** The ladder's courts in order: every court but the beginner one. */
export function ladderCourts(courts: number, beginnerCourt = BEGINNER_COURT): number[] {
  return Array.from({ length: courts }, (_, i) => i + 1).filter((c) => c !== beginnerCourt);
}

/**
 * Plan a main round with the beginner court set aside (games or coaching):
 * the tagged newbies are out of the draw; everyone else plays the session's
 * format on the other courts, in order. Nobody is dealt onto the beginner court.
 */
export function planCoached(
  ctx: EngineContext,
  format: FormatStrategy,
  newbies: Iterable<string>,
  coachedCourt = BEGINNER_COURT,
): RoundPlan {
  const tagged = new Set(newbies);
  const playing = ctx.players.filter((p) => !tagged.has(p));
  const inDraw = new Set(playing);
  const plan = format.planRound({
    ...ctx,
    players: playing,
    courts: ctx.courts - 1,
    standings: ctx.standings.filter((s) => inDraw.has(s.playerId)),
    busy: ctx.busy?.filter((p) => inDraw.has(p)),
  });
  const others = ladderCourts(ctx.courts, coachedCourt);
  return { matches: plan.matches.map((m) => ({ ...m, court: others[m.court - 1] ?? m.court })), byes: plan.byes };
}

/**
 * The beginner court's next game: four of the newbies (`ctx.players`), dealt
 * Americano-style from the beginner track's own history — fresh partners,
 * sit-outs shared fairly — with no level grouping and no ladder standings.
 *
 * Who plays is chosen here, not by the general sit-out rule. That rule breaks
 * ties by "sat longest ago", which on a single court with 8 newbies sends the
 * same two groups of four on and off forever (Dec 10 dry run). Instead, among
 * everyone tied on games sat out, the four who have shared a court least play
 * together, so the group mixes from the third game on.
 */
export function planBeginnerGame(ctx: EngineContext, beginnerCourt = BEGINNER_COURT): RoundPlan {
  const base: EngineContext = {
    ...ctx,
    courts: 1,
    levels: undefined,
    groupByLevel: false,
    standings: [],
    teams: undefined,
    busy: undefined,
  };
  const four = ctx.players.length > 4 ? pickBeginnerFour(base) : null;
  const plan = americano.planRound(four ? { ...base, players: four } : base);
  const playing = new Set(plan.matches.flatMap((m) => [...m.a, ...m.b]));
  const byes = four ? ctx.players.filter((p) => !playing.has(p)) : plan.byes;
  return { matches: plan.matches.map((m) => ({ ...m, court: beginnerCourt })), byes };
}

/** Too many to weigh every four: fall back to the general rule. */
const MAX_BEGINNER_POOL = 16;

/**
 * The four to put on the beginner court. Fair first: nobody plays while
 * someone with more sit-outs waits. Among the fair fours, the one whose
 * players have shared a court least (as partners count most), with a small
 * nudge against sitting the same person out twice in a row.
 */
export function pickBeginnerFour(ctx: EngineContext): string[] | null {
  const players = ctx.players;
  if (players.length <= 4 || players.length > MAX_BEGINNER_POOL) return null;
  const byes = (p: string) => ctx.byeCounts[p] ?? 0;
  const satLast = (p: string) => (ctx.lastByeRound[p] ?? 0) === ctx.roundNumber - 1 && ctx.roundNumber > 1;
  const met = (x: string, y: string) => {
    const k = pairKey(x, y);
    return 3 * (ctx.partnerCounts[k] ?? 0) + (ctx.opponentCounts[k] ?? 0);
  };
  let best: string[] | null = null;
  let bestCost = Infinity;
  const n = players.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++) {
          const four = [players[a], players[b], players[c], players[d]];
          const inFour = new Set(four);
          const sitting = players.filter((p) => !inFour.has(p));
          // Fair: every sitter has sat out no more than every player on court.
          if (Math.max(...sitting.map(byes)) > Math.min(...four.map(byes))) continue;
          let cost = 0;
          for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) cost += met(four[i], four[j]) ** 2;
          cost += 2 * sitting.filter(satLast).length;
          cost += ctx.rng() * 0.5; // equal fours: any of them
          if (cost < bestCost) {
            bestCost = cost;
            best = four;
          }
        }
  return best;
}
