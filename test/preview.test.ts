import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACTIVATE_META, PROFILE_NIGHT_META, inviteText } from "../src/worker/lib/preview";

const night = { startsAt: Date.UTC(2027, 0, 8, 0, 0), venue: "Center Court", maxPlayers: 20, fixedTeams: false, mixedPairs: false, status: "open" };
const text = (over: Partial<typeof night>, inCount: number) => inviteText({ ...night, ...over }, inCount, "America/New_York");

describe("inviteText", () => {
  it("says when, where and what to do, and keeps quiet about an empty list", () => {
    expect(text({}, 0)).toBe("Thu Jan 7 at 7:00 PM, Center Court. A new partner every game. Tap to save your spot.");
  });
  it("says how many are in once there's a crowd, and hurries people when it's nearly full", () => {
    expect(text({}, 9)).toContain("9 people are in.");
    expect(text({}, 19)).toContain("Only 1 spot left.");
  });
  it("offers the waitlist on a full night", () => {
    expect(text({}, 20)).toBe("Thu Jan 7 at 7:00 PM, Center Court. A new partner every game. Full, but you can join the waitlist.");
  });
  it("copes without a date or a place, and never promises new partners to fixed teams", () => {
    expect(text({ startsAt: null, venue: null, fixedTeams: true }, 0)).toBe("Same partner all night. Tap to save your spot.");
  });
  it("invites people into a night that's being played", () => {
    expect(text({ status: "active" }, 9)).toContain("come join the next round.");
  });
});

describe("the sign-up night's card", () => {
  it("has its own picture, and the file is there", () => {
    expect(PROFILE_NIGHT_META.title).toBe("Sign up or update your profile");
    expect(existsSync(`public${PROFILE_NIGHT_META.image!.split("?")[0]}`)).toBe(true);
  });
});

describe("the /activate card", () => {
  it("has its own picture, and the file is there", () => {
    expect(ACTIVATE_META.title).toBe("Activate your player profile");
    expect(existsSync(`public${ACTIVATE_META.image!.split("?")[0]}`)).toBe(true);
  });
});
