import { describe, expect, it } from "vitest";
import { finalPlaces, finalsBoard, gamesEach, ladderRounds, matchDeadline, nextFunGame, promotableTeams, singles, teamsIn, waitingUnits, withPlaces } from "../src/shared/teamNight";
import type { MatchRow, RoundRow, StandingRow } from "../src/shared/types";

let joined = 0;
const p = (id: string, status = "confirmed", partnerId: string | null = null, extra: { soloOk?: boolean } = {}) => ({ id, status, partnerId, joinedAt: ++joined, ...extra });
const pair = (a: string, b: string, status = "confirmed") => [p(a, status, b), p(b, status, a)];

describe("who's with whom", () => {
  it("a team needs both to agree and both to have a spot", () => {
    const roster = [...pair("a", "b"), p("c", "confirmed", "a"), p("d", "confirmed", "e"), p("e", "waitlist", "d"), p("f", "dropped")];
    expect(teamsIn(roster).map((t) => t.map((x) => x.id))).toEqual([["a", "b"]]);
    expect(singles(roster).map((x) => x.id)).toEqual(["c", "d"]);
  });
  it("two partners are one place in line", () => {
    const roster = [p("a", "waitlist"), ...pair("b", "c", "waitlist"), p("d", "waitlist")];
    expect(waitingUnits(roster).map((u) => u.map((x) => x.id))).toEqual([["a"], ["b", "c"], ["d"]]);
  });
});

describe("coming off the waitlist", () => {
  const full = (n: number) => Array.from({ length: n }, (_, i) => p(`in${i}`));
  it("a pair goes in together, or keeps its place while a single takes the one spot", () => {
    const line = [...pair("a", "b", "waitlist"), p("c", "waitlist")];
    expect(promotableTeams([...full(4), ...line], 6)).toEqual({ ids: ["a", "b"], splits: [] });
    expect(promotableTeams([...full(5), ...line], 6)).toEqual({ ids: ["c"], splits: [] });
    expect(promotableTeams([...full(6), ...line], 6)).toEqual({ ids: [], splits: [] });
  });
  it("someone who'd play with anyone can take the single spot", () => {
    const line = [p("a", "waitlist", "b"), p("b", "waitlist", "a", { soloOk: true }), p("c", "waitlist")];
    expect(promotableTeams([...full(5), ...line], 6)).toEqual({ ids: ["b"], splits: ["b"] });
  });
});

describe("when the rest are matched", () => {
  const ET = "America/New_York";
  it("noon on the day, where the games are", () => {
    expect(matchDeadline(Date.UTC(2027, 0, 15, 1), ET)).toBe(Date.UTC(2027, 0, 14, 17)); // Thursday 8 PM in Miami: noon there
    expect(matchDeadline(Date.UTC(2027, 6, 16, 0), ET)).toBe(Date.UTC(2027, 6, 15, 16)); // and in summer time
  });
  it("three hours before a night that starts early; never without a date", () => {
    expect(matchDeadline(Date.UTC(2027, 0, 14, 16), ET)).toBe(Date.UTC(2027, 0, 14, 13));
    expect(matchDeadline(null, ET)).toBeNull();
  });
});

describe("how much everyone plays", () => {
  const night = { teamFinals: 4 as const, durationMin: 120, pointsPerMatch: 16, maxPlayers: 32, courts: 3 };
  it("two hours, 32 players, 3 courts: eight rounds, three games each, then the finals", () => {
    expect(ladderRounds(night)).toBe(8);
    expect(gamesEach(night)).toBe("3");
    expect(gamesEach({ ...night, maxPlayers: 36 })).toBe("2 to 3");
    expect(gamesEach({ ...night, durationMin: null })).toBeNull();
  });
});

const game = (a: string, b: string, scoreA: number | null, scoreB: number | null): MatchRow => ({
  id: `${a}${b}`, roundId: "r", court: 1, a: [`${a}1`, `${a}2`], b: [`${b}1`, `${b}2`], teamA: a, teamB: b, scoreA, scoreB, status: scoreA == null ? "pending" : "confirmed", submittedBy: null,
});
const round = (number: number, matches: MatchRow[]): RoundRow => ({ id: `${number}`, number, createdAt: 0, byes: [], matches, complete: matches.every((m) => m.scoreA != null), track: "finals" });
const table = ["A", "B", "C", "D", "E"].map((playerId) => ({ playerId, name: playerId, ranked: true })) as StandingRow[];

describe("the finals", () => {
  const semis = round(1, [game("A", "D", 9, 8), game("B", "C", 6, 10)]);
  it("nothing is decided before the final has a score", () => {
    expect(finalPlaces(4, [semis, round(2, [game("A", "C", null, null), game("D", "B", 10, 6)])], table)).toBeNull();
    expect(finalsBoard(4, [semis]).final).toBeUndefined();
  });
  it("places one to four, then the table's order", () => {
    const places = finalPlaces(4, [semis, round(2, [game("A", "C", 6, 10), game("D", "B", 10, 6)])], table);
    expect(places?.map((x) => [x.place, x.key, x.how])).toEqual([[1, "C", "Won the final"], [2, "A", "Lost the final"], [3, "D", "Won third place"], [4, "B", "Lost the third place game"]]);
    expect(withPlaces(table, places).map((r) => r.playerId)).toEqual(["C", "A", "D", "B", "E"]);
  });
  it("third place not played: the higher on the table", () => {
    const places = finalPlaces(4, [semis, round(2, [game("A", "C", 10, 6), game("D", "B", null, null)])], table);
    expect(places?.slice(2).map((x) => x.key)).toEqual(["B", "D"]);
  });
  it("top two is one game", () => {
    expect(finalPlaces(2, [round(1, [game("A", "B", 7, 9)])], table)?.map((x) => x.key)).toEqual(["B", "A"]);
  });
  it("games for fun go around", () => {
    const first = nextFunGame(["E", "F", "G", "H"], [])!;
    expect(first).toEqual(["E", "F"]);
    expect(nextFunGame(["E", "F", "G", "H"], [round(1, [game("E", "F", null, null)])])).toEqual(["G", "H"]);
    expect(nextFunGame(["E"], [])).toBeNull();
  });
});
