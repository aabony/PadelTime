import { describe, expect, it } from "vitest";
import { NIGHT_TYPE_KEYS, flagsOf, nightTypeOf, NIGHT_TYPES, pickNightType } from "../src/shared/nightTypes";

describe("night types", () => {
  it("every type round-trips through its switches", () => {
    for (const key of NIGHT_TYPE_KEYS) expect(nightTypeOf(flagsOf(key))).toBe(key);
  });
  it("switches that match no type read as custom", () => {
    expect(nightTypeOf({ format: "americano", beginnerCourt: true, competitiveSitouts: false, fixedTeams: false })).toBeNull();
    expect(nightTypeOf({ format: "mexicano", beginnerCourt: false, competitiveSitouts: false, fixedTeams: false })).toBeNull();
  });
  it("team night is the ladder with one partner all night", () => {
    expect(flagsOf("team")).toEqual({ format: "mexicano", beginnerCourt: false, competitiveSitouts: false, fixedTeams: true });
  });
  it("open night is the ladder with the beginner court; tournament adds competitive sit-outs", () => {
    expect(flagsOf("open")).toEqual({ format: "mexicano", beginnerCourt: true, competitiveSitouts: false, fixedTeams: false });
    expect(flagsOf("tournament")).toEqual({ format: "mexicano", beginnerCourt: true, competitiveSitouts: true, fixedTeams: false });
    expect(flagsOf("social")).toEqual({ format: "americano", beginnerCourt: false, competitiveSitouts: false, fixedTeams: false });
  });
});

describe("night type names", () => {
  it("lead with the padel format each one runs on", () => {
    expect(NIGHT_TYPES.social.name).toBe("Americano / Social");
    expect(NIGHT_TYPES.open.name).toBe("Mexicano / Open night");
    expect(NIGHT_TYPES.tournament.name).toBe("Mexicano / Tournament");
    expect(NIGHT_TYPES.team.name).toBe("Team Mexicano");
    for (const t of Object.values(NIGHT_TYPES)) expect(t.name.toLowerCase()).toContain(t.format);
  });
});

describe("picking a night type", () => {
  const form = { ...flagsOf("open"), groupByLevel: false, pointsPerMatch: 24, teamFinals: 0 as const, name: "Thursday" };
  it("a team night brings its own setup, and leaving it puts the points back", () => {
    const team = pickNightType<typeof form | (Omit<typeof form, "teamFinals"> & { teamFinals: 0 | 2 | 4 })>(form, "team", 24);
    expect(team).toMatchObject({ fixedTeams: true, groupByLevel: true, pointsPerMatch: 16, teamFinals: 4, name: "Thursday" });
    expect(pickNightType(team, "social", 24)).toMatchObject({ fixedTeams: false, groupByLevel: false, pointsPerMatch: 24, teamFinals: 0 });
  });
  it("points already in play don't move", () => {
    expect(pickNightType<Omit<typeof form, "teamFinals"> & { teamFinals: 0 | 2 | 4 }>(form, "team", null).pointsPerMatch).toBe(24);
  });
  it("between the other types only the switches change", () => {
    expect(pickNightType({ ...form, groupByLevel: true, pointsPerMatch: 32 }, "tournament", 24)).toMatchObject({ groupByLevel: true, pointsPerMatch: 32, competitiveSitouts: true });
  });
});
