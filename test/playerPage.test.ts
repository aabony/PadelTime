import { describe, expect, it } from "vitest";
import { addUp, isUpcoming, ordinal, pageCodeFrom, pageMeta, pageNames, pagePath, winPercent } from "../src/shared/playerPage";

const code = "3f9c0a71b2de";

describe("player page address", () => {
  it("reads the code whatever the name before it is now", () => {
    expect(pagePath("Andrew", code)).toBe(`/p/andrew-${code}`);
    expect(pagePath("José María", code)).toBe(`/p/jose-maria-${code}`);
    expect(pagePath("דנה", code)).toBe(`/p/${code}`);
    for (const slug of [`andrew-${code}`, `drew-${code.toUpperCase()}`, code]) expect(pageCodeFrom(slug)).toBe(code);
  });
  it("anything else leads nowhere", () => {
    for (const slug of ["", "andrew", `andrew${code}`, "andrew-3f9c", `${code}-andrew`]) expect(pageCodeFrom(slug)).toBeNull();
  });
});

it("shows a first name and last initial only", () => {
  expect(pageNames({ firstName: "Dana", lastName: "Levi", name: "Dana Levi" })).toEqual({ first: "Dana", name: "Dana L." });
  expect(pageNames({ firstName: null, lastName: null, name: "Dana Levi" }).name).toBe("Dana L.");
  expect(pageNames({ firstName: null, lastName: null, name: "" }).name).toBe("Player");
});

it("adds nights up; a tie is a game played, not a game won", () => {
  const s = addUp([
    { points: 50, games: 4, wins: 2, losses: 1, ties: 1 },
    { points: 30, games: 2, wins: 1, losses: 1, ties: 0 },
  ]);
  expect(s).toEqual({ points: 80, games: 6, wins: 3, losses: 2, ties: 1, nights: 2 });
  expect(winPercent(s)).toBe(50);
  expect(winPercent(addUp([]))).toBeNull();
});

it("upcoming means open or on, and not one forgotten open last month", () => {
  const at = Date.UTC(2026, 11, 24);
  const day = 24 * 3600_000;
  expect(isUpcoming({ status: "open", startsAt: at + day }, at)).toBe(true);
  expect(isUpcoming({ status: "active", startsAt: at - 3600_000 }, at)).toBe(true);
  expect(isUpcoming({ status: "open", startsAt: null }, at)).toBe(true);
  expect(isUpcoming({ status: "open", startsAt: at - 30 * day }, at)).toBe(false);
  for (const status of ["draft", "complete", "cancelled"]) expect(isUpcoming({ status, startsAt: at + day }, at)).toBe(false);
});

it("link preview carries the level and numbers", () => {
  const stats = addUp([{ points: 41, games: 3, wins: 2, losses: 1, ties: 0 }]);
  expect(pageMeta({ name: "Dana L.", level: 3, stats })).toEqual({ title: "Dana L. plays at BH Padel", description: "Intermediate. 41 points won, 3 games played, 67% wins." });
  expect(pageMeta({ name: "Dana L.", level: null, stats: addUp([]) }).description).toBe("First game coming soon.");
});

it("ordinals", () => expect([1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]));
