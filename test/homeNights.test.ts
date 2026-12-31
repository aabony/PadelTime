import { describe, expect, it } from "vitest";
import { headlineNight, homeNights, howSoon, type HomeNight } from "../src/shared/homeNights";

const NOW = Date.UTC(2026, 11, 24, 23);
const DAY = 86_400_000;
const n = (id: string, days: number | null, over: Partial<HomeNight> = {}) => ({
  id, status: "open" as const, startsAt: days == null ? null : NOW + days * DAY, durationMin: 120, myStatus: null, ...over,
});
const ids = (list: { id: string }[]) => list.map((x) => x.id);

describe("the home screen's nights", () => {
  it("puts the soonest first, then no date yet, then nights nobody closed", () => {
    const { upNext } = homeNights([n("old", -9), n("tbd", null), n("dec31", 7), n("tonight", 0), n("jan", 14)], () => true, NOW);
    expect(ids(upNext)).toEqual(["tonight", "dec31", "jan", "tbd", "old"]);
  });
  it("keeps the nights a player is in apart from the ones they could join", () => {
    const r = homeNights(
      [n("in", 3, { myStatus: "confirmed" }), n("waiting", 2, { myStatus: "waitlist" }), n("left", 4, { myStatus: "dropped" }), n("new", 1)],
      () => false,
      NOW,
    );
    expect(ids(r.upNext)).toEqual(["waiting", "in"]);
    expect(ids(r.canJoin)).toEqual(["new", "left"]);
  });
  it("never offers a player a draft, a cancelled night or one that's over", () => {
    const r = homeNights([n("draft", 2, { status: "draft" }), n("off", 2, { status: "cancelled" }), n("earlier today", -0.2)], () => false, NOW);
    expect(r.canJoin).toEqual([]);
  });
  it("shows an organizer the nights they run, drafts too, and offers them the rest", () => {
    const r = homeNights([n("mine", 3, { status: "draft" }), n("someone else's", 1), n("their draft", 2, { status: "draft" })], (x) => x.id === "mine", NOW);
    expect(ids(r.upNext)).toEqual(["mine"]);
    expect(ids(r.canJoin)).toEqual(["someone else's"]);
  });
  it("lists past nights newest first", () => {
    const r = homeNights([n("a", -20, { status: "complete" }), n("b", -5, { status: "complete" })], () => false, NOW);
    expect(ids(r.past)).toEqual(["b", "a"]);
  });
});

describe("the night at the top of the home screen", () => {
  it("is the one being played, then the next one, then one they could join", () => {
    const later = n("later", 5);
    const now = n("now", 0, { status: "active" });
    const next = n("next", -0.1);
    const join = n("join", 1);
    expect(headlineNight([next, now, later], [join], NOW)?.id).toBe("now");
    expect(headlineNight([next, later], [join], NOW)?.id).toBe("next");
    expect(headlineNight([], [join], NOW)?.id).toBe("join");
    expect(headlineNight([], [], NOW)).toBeNull();
  });
  it("is never a night left open long ago", () => {
    expect(headlineNight([n("old", -9, { status: "active" })], [], NOW)).toBeNull();
  });
  it("says how soon it is by calendar day", () => {
    const now = new Date(2026, 11, 31, 14).getTime();
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).getTime();
    expect(howSoon(at(31, 20), now)).toBe("Tonight");
    expect(howSoon(at(31, 15), now)).toBe("Today");
    expect(howSoon(at(32, 9), now)).toBe("Tomorrow");
    expect(howSoon(at(38, 20), now)).toBe("In 7 days");
    expect(howSoon(at(30, 20), now)).toBeNull();
    expect(howSoon(null, now)).toBeNull();
  });
});
