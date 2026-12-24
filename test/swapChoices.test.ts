import { describe, expect, it } from "vitest";
import { courtBoard } from "../src/shared/courtBoard";
import { onCourtNow, suggestSwap, swapChoices, teamSwapChoices } from "../src/shared/swapChoices";
import type { MatchRow, RoundRow } from "../src/shared/types";

const T0 = 1_000_000;
const MIN = 60_000;
let seq = 0;
const game = (court: number, players: string, scoredAt: number | null = null): MatchRow => {
  const [a1, a2, b1, b2] = players.split("");
  return {
    id: `m${++seq}`, roundId: "r", court, a: [a1, a2], b: [b1, b2],
    scoreA: scoredAt == null ? null : 10, scoreB: scoredAt == null ? null : 6,
    status: scoredAt == null ? "pending" : "confirmed", submittedBy: null, confirmedAt: scoredAt,
  };
};
const round = (number: number, createdAt: number, matches: MatchRow[], byes: string[] = []): RoundRow => ({
  id: `r${number}`, number, createdAt, byes, matches, complete: matches.every((m) => m.status === "confirmed"), track: "main",
});

// Dec 10: court 1 is slow, still on round 1; court 2 has moved on to its round 2 game.
const r1 = round(1, T0, [game(1, "abcd"), game(2, "efgh", T0 + 10 * MIN)], ["i", "j", "k"]);
const r2 = round(2, T0 + 5 * MIN, [game(1, "ijka"), game(2, "efhg")], ["b", "c", "d"]);
const now = T0 + 16 * MIN;

describe("the court board's up-next promise", () => {
  it("a court already on the round on deck says which courts its next game waits on", () => {
    const board = courtBoard([r1, r2], now);
    const c2 = board.find((c) => c.court === 2)!;
    expect(c2.next).toBeNull();
    expect(c2.nextAfter).toEqual([1]);
    expect(board.find((c) => c.court === 1)!.next).not.toBeNull();
  });
});

describe("swap choices", () => {
  it("knows who is on a court right now", () => {
    const live = onCourtNow([r1, r2], now);
    expect(live.get("a")).toBe(1);
    expect(live.get("e")).toBe(2);
    expect(live.has("i")).toBe(false);
  });

  it("puts rested sitters first, and flags sitters who are still playing a game right now", () => {
    // Swapping someone out of court 1's round 2 game: b, c, d sit round 2 but are playing round 1 on court 1 now.
    const r2b = round(2, T0 + 5 * MIN, [game(1, "ijkl"), game(2, "efhg")], ["a", "b", "c", "d", "m"]);
    const choices = swapChoices({ rounds: [r1, r2b], round: r2b, game: r2b.matches[0], out: "i", here: ["n"], now });
    const ready = choices.filter((c) => c.group === "ready").map((c) => c.ids[0]);
    const busy = choices.filter((c) => c.group === "busy").map((c) => c.ids[0]);
    // m and the late arrival n have played nothing: first. Nobody on court is "ready".
    expect(ready).toEqual(expect.arrayContaining(["m", "n"]));
    expect(ready).not.toContain("a");
    expect(busy.sort()).toEqual(["a", "b", "c", "d"]);
    expect(choices.find((c) => c.ids[0] === "n")!.late).toBe(true);
    expect(choices.filter((c) => c.group === "trade").map((c) => c.tradeCourt)).toEqual([2, 2, 2, 2]);
  });

  it("orders ready players by fewest games, then longest rest; mixed pairs puts the same gender first", () => {
    const g1 = round(1, T0, [game(1, "abcd", T0 + 5 * MIN), game(2, "efgh", T0 + 12 * MIN)], []);
    const g2 = round(2, T0 + 5 * MIN, [game(1, "ijkl")], ["a", "b", "e", "f"]);
    const t = T0 + 14 * MIN;
    const plain = swapChoices({ rounds: [g1, g2], round: g2, game: g2.matches[0], out: "i", here: [], now: t });
    // a, b rested 9 min; e, f only 2.
    expect(plain.slice(0, 2).map((c) => c.ids[0]).sort()).toEqual(["a", "b"]);
    expect(plain[0].restMin).toBe(9);
    const genders = { i: "woman", f: "woman", a: "man", b: "man", e: "man" };
    const mixed = swapChoices({ rounds: [g1, g2], round: g2, game: g2.matches[0], out: "i", here: [], now: t, genders, mixedPairs: true });
    expect(mixed[0].ids[0]).toBe("f");
    expect(mixed[1].sameGender).toBe(false);
  });
});

describe("who the app suggests", () => {
  // Round 1 done: i sat, everyone else played. Round 2 (court 1) is up next: "a" isn't back yet.
  const g1 = round(1, T0, [game(1, "abcd", T0 + 10 * MIN), game(2, "efgh", T0 + 10 * MIN)], ["i", "j"]);
  const g2 = round(2, T0 + 5 * MIN, [game(1, "acij")], ["b", "d", "e", "k"]);
  const at = T0 + 12 * MIN;
  const level = () => 8;
  const pick = (o: Partial<Parameters<typeof swapChoices>[0]>, perGame: (id: string) => number = level) => {
    const choices = swapChoices({ rounds: [g1, g2], round: g2, game: g2.matches[0], out: "a", here: [], now: at, ...o });
    return suggestSwap(choices, { mate: "c", rounds: [g1, g2], perGame, out: "a" })?.ids[0];
  };

  it("puts on whoever has played least", () => {
    expect(pick({})).toBe("k");
  });

  it("never suggests someone taking the round off, but still lists them, last", () => {
    expect(pick({ away: new Set(["k"]) })).not.toBe("k");
    const ready = swapChoices({ rounds: [g1, g2], round: g2, game: g2.matches[0], out: "a", here: [], now: at, away: new Set(["k"]) }).filter((c) => c.group === "ready");
    expect(ready.at(-1)).toMatchObject({ ids: ["k"], away: true });
  });

  it("with games and rest equal, avoids a repeat partner, then picks the closest level of play", () => {
    // d already partnered c in round 1; b and e haven't. e plays closer to a.
    const points: Record<string, number> = { a: 9, b: 4, d: 9, e: 8 };
    expect(pick({ away: new Set(["k"]) }, (id) => points[id] ?? -1)).toBe("e");
  });

  it("mixed pairs: a player of the same gender comes on first", () => {
    const genders = { a: "woman", b: "man", d: "woman", e: "man", k: "man" };
    expect(pick({ genders, mixedPairs: true })).toBe("d");
  });

  it("falls back to someone still playing, and to nobody when only trades are left", () => {
    const live = round(1, T0, [game(1, "abcd")]);
    const next = round(2, T0 + 5 * MIN, [game(1, "abxy")], ["c", "d"]);
    const some = swapChoices({ rounds: [live, next], round: next, game: next.matches[0], out: "x", here: [], now: at });
    expect(suggestSwap(some, { rounds: [live, next], perGame: level, out: "x" })?.group).toBe("busy");
    const full = round(1, T0, [game(1, "abcd"), game(2, "efgh")]);
    const none = swapChoices({ rounds: [full], round: full, game: full.matches[0], out: "a", here: [], now: at });
    expect(none.length).toBe(4);
    expect(suggestSwap(none, { rounds: [full], perGame: level, out: "a" })).toBeNull();
  });

  it("teams that stay together are offered as teams, once each", () => {
    const t1 = round(1, T0, [game(1, "abcd"), game(2, "efgh")], ["i", "j", "k"]);
    const partners = new Map(["ab", "cd", "ef", "gh", "ij"].flatMap(([x, y]) => [[x, y], [y, x]] as [string, string][]));
    const teams = teamSwapChoices({ rounds: [t1], round: t1, game: t1.matches[0], here: [], partners, now: at });
    expect(teams.map((c) => [c.group, [...c.ids].sort().join("")])).toEqual([["ready", "ij"], ["trade", "ef"], ["trade", "gh"]]);
  });
});
