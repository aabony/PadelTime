// Who can come on in a swap, ordered for a stressed organizer on a small phone:
// the people who are free and rested first, the ones still playing a game
// right now last (swapping them in means a court waits, and they play two in a row).

import { courtBoard } from "./courtBoard";
import type { MatchRow, RoundRow } from "./types";

export type SwapGroup = "ready" | "busy" | "trade";

export interface SwapChoice {
  ids: string[];
  group: SwapGroup;
  /** Games played tonight (finished or on court now). */
  games: number;
  /** Minutes since their last game ended; null if they haven't finished one yet. */
  restMin: number | null;
  /** The court they're playing on right now, if any. */
  onCourt: number | null;
  /** trade: the court of the game they'd swap from (they trade places). */
  tradeCourt: number | null;
  /** trade: which side of that game (colour band). */
  team: number | null;
  /** Already dealt into the game after this one (on that court): putting them on now means two in a row. */
  upNextOn: number | null;
  /** Not in this round at all (arrived after it was dealt). */
  late: boolean;
  /** Mixed pairs: the same gender as the player going off, so the teams stay mixed. Null when not relevant. */
  sameGender: boolean | null;
  /** Sitting this round out by choice (a break): never suggested, still there to pick. */
  away: boolean;
}

const four = (m: MatchRow) => [...m.a, ...m.b];

/** Who is physically on a court right now, by court — the games the court board shows as playing. */
export function onCourtNow(rounds: RoundRow[], now: number): Map<string, number> {
  const out = new Map<string, number>();
  for (const c of courtBoard(rounds, now)) {
    if ((c.state === "live" || c.state === "go") && c.game) for (const p of four(c.game)) out.set(p, c.court);
  }
  // The beginner court's own games run outside the main rounds: an unscored one is on court.
  for (const r of rounds) {
    if (r.track !== "beginner") continue;
    for (const m of r.matches) if (m.status !== "confirmed") for (const p of four(m)) out.set(p, m.court);
  }
  return out;
}

/** Games played and minutes rested, per player. */
export function playerLoad(rounds: RoundRow[], now: number) {
  const live = onCourtNow(rounds, now);
  const games = new Map<string, number>();
  const lastEnd = new Map<string, number>();
  for (const r of rounds) {
    for (const m of r.matches) {
      if (m.status !== "confirmed") continue;
      for (const p of four(m)) {
        games.set(p, (games.get(p) ?? 0) + 1);
        if (m.confirmedAt) lastEnd.set(p, Math.max(lastEnd.get(p) ?? 0, m.confirmedAt));
      }
    }
  }
  // A game on court now counts as played (it's under way).
  for (const p of live.keys()) games.set(p, (games.get(p) ?? 0) + 1);
  return {
    live,
    games: (id: string) => games.get(id) ?? 0,
    restMin: (id: string) => (live.has(id) ? null : lastEnd.has(id) ? Math.max(0, Math.round((now - lastEnd.get(id)!) / 60000)) : null),
  };
}

export function swapChoices(o: {
  rounds: RoundRow[];
  round: RoundRow;
  game: MatchRow;
  out: string;
  /** Checked-in players who can play (same pool as the game). */
  here: string[];
  /** Restrict who can come on (beginner pools don't mix). */
  allowed?: (id: string) => boolean;
  genders?: Record<string, string | null | undefined>;
  mixedPairs?: boolean;
  /** Taking this round off. */
  away?: Set<string>;
  now: number;
}): SwapChoice[] {
  const ok = o.allowed ?? (() => true);
  const load = playerLoad(o.rounds, o.now);
  const want = o.mixedPairs ? o.genders?.[o.out] : null;
  const same = (id: string) => (want ? o.genders?.[id] === want : null);
  const inRound = new Set([...o.round.byes, ...o.round.matches.flatMap(four)]);
  // Games dealt after this round that haven't started: someone in one plays it straight after.
  const later = o.rounds.filter((r) => r.number > o.round.number && r.track === o.round.track).flatMap((r) => r.matches).filter((m) => m.status === "pending" && m.scoreA == null);
  const upNextOn = (id: string) => later.find((m) => four(m).includes(id))?.court ?? null;
  const base = (id: string) => ({
    ids: [id],
    games: load.games(id),
    restMin: load.restMin(id),
    onCourt: load.live.get(id) ?? null,
    tradeCourt: null,
    team: null,
    sameGender: same(id),
    upNextOn: upNextOn(id),
    away: !!o.away?.has(id),
  });
  const off: SwapChoice[] = [
    ...o.round.byes.filter(ok).map((id) => ({ ...base(id), late: false })),
    ...o.here.filter((id) => !inRound.has(id) && ok(id)).map((id) => ({ ...base(id), late: true })),
  ].map((c) => ({ ...c, group: c.onCourt != null ? ("busy" as const) : ("ready" as const) }));
  const trades: SwapChoice[] = o.round.matches
    .filter((x) => x.id !== o.game.id && x.scoreA == null && x.status === "pending" && ok(x.a[0]))
    .flatMap((x) => four(x).map((id) => ({ ...base(id), late: false, group: "trade" as const, tradeCourt: x.court, team: x.a.includes(id) ? 0 : 1 })));
  // Same gender first (mixed pairs), then fewest games, then longest rest (never played counts as longest).
  const rest = (c: SwapChoice) => (c.restMin == null ? (c.games === 0 ? Infinity : -1) : c.restMin);
  // Someone already dealt the next game goes after those who aren't.
  const order = (x: SwapChoice, y: SwapChoice) =>
    Number(x.away) - Number(y.away) ||
    Number(x.upNextOn != null) - Number(y.upNextOn != null) ||
    Number(y.sameGender === true) - Number(x.sameGender === true) || x.games - y.games || rest(y) - rest(x);
  return [...off.filter((c) => c.group === "ready").sort(order), ...off.filter((c) => c.group === "busy").sort(order), ...trades];
}

/** Keep teams together: the same list, by whole team. `partners` maps each player to their partner. */
export function teamSwapChoices(o: {
  rounds: RoundRow[];
  round: RoundRow;
  game: MatchRow;
  here: string[];
  partners: Map<string, string>;
  away?: Set<string>;
  now: number;
}): SwapChoice[] {
  const singles = swapChoices({ ...o, out: "" });
  const byId = new Map(singles.map((c) => [c.ids[0], c]));
  const seen = new Set<string>();
  const out: SwapChoice[] = [];
  for (const c of singles) {
    const id = c.ids[0];
    if (seen.has(id)) continue;
    // On another court the team is that side of the game; off court it's the two partners, both free.
    const side = c.group === "trade" ? o.round.matches.flatMap((m) => [m.a, m.b]).find((s) => s.includes(id))?.find((x) => x !== id) : o.partners.get(id);
    const mate = side ? byId.get(side) : undefined;
    if (!mate || (mate.group === "trade") !== (c.group === "trade")) continue;
    seen.add(id).add(mate.ids[0]);
    out.push({
      ...c,
      ids: [id, mate.ids[0]],
      group: c.group === "busy" || mate.group === "busy" ? "busy" : c.group,
      onCourt: c.onCourt ?? mate.onCourt,
      restMin: c.restMin == null || mate.restMin == null ? null : Math.min(c.restMin, mate.restMin),
      upNextOn: c.upNextOn ?? mate.upNextOn,
      late: c.late || mate.late,
      away: c.away || mate.away,
    });
  }
  const rank = { ready: 0, busy: 1, trade: 2 } as const;
  return out.map((c, i) => ({ c, i })).sort((x, y) => rank[x.c.group] - rank[y.c.group] || Number(x.c.away) - Number(y.c.away) || x.i - y.i).map(({ c }) => c);
}

/** Minutes of rest that make no difference between two people: about one game. */
const REST_STEP = 12;

/**
 * Who to put on for someone who's missing: free now, fewest games so far, then a
 * full game's more rest, then a partner they haven't had yet, then the closest
 * on the table to the player going off, so the game stays even. If nobody is
 * free, whoever is about to come off a court. Null: only trades are left.
 */
export function suggestSwap(
  choices: SwapChoice[],
  o: {
    /** The rest of their team: who has partnered them already tonight. */
    mate?: string;
    rounds: RoundRow[];
    /** Points a game; -1 before a first game. */
    perGame: (id: string) => number;
    out: string;
  },
): SwapChoice | null {
  const together = (id: string) =>
    o.mate ? o.rounds.flatMap((r) => r.matches).filter((m) => [m.a, m.b].some((s) => s.includes(id) && s.includes(o.mate!))).length : 0;
  const gap = (id: string) => (o.perGame(id) < 0 || o.perGame(o.out) < 0 ? 0 : Math.abs(o.perGame(id) - o.perGame(o.out)));
  const key = (c: SwapChoice) => [
    c.sameGender === false ? 1 : 0,
    c.upNextOn != null ? 1 : 0,
    c.games,
    c.restMin == null ? (c.games === 0 ? -Infinity : 0) : -Math.floor(c.restMin / REST_STEP),
    together(c.ids[0]),
    gap(c.ids[0]),
  ];
  for (const group of ["ready", "busy"] as const) {
    const best = choices
      .filter((c) => c.group === group && !c.away)
      .map((c, i) => ({ c, k: [...key(c), i] }))
      .sort((x, y) => {
        const at = x.k.findIndex((v, i) => v !== y.k[i]);
        return at < 0 ? 0 : x.k[at] < y.k[at] ? -1 : 1;
      })[0];
    if (best) return best.c;
  }
  return null;
}
