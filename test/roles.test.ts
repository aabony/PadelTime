import { describe, expect, it } from "vitest";
import { flagsOf, parseRole, roleLock, roleOf } from "../src/shared/roles";

describe("roles", () => {
  it("each role includes the one before it", () => {
    expect(flagsOf("player")).toEqual({ isOrganizer: false, isAdmin: false });
    expect(flagsOf("organizer")).toEqual({ isOrganizer: true, isAdmin: false });
    expect(flagsOf("admin")).toEqual({ isOrganizer: true, isAdmin: true });
    for (const r of ["player", "organizer", "admin"] as const) expect(roleOf(flagsOf(r))).toBe(r);
  });
  it("only known roles are accepted", () => {
    expect(parseRole("organizer")).toBe("organizer");
    expect(parseRole("owner")).toBeNull();
    expect(parseRole(undefined)).toBeNull();
  });
  it("your own role and settings admins are locked", () => {
    expect(roleLock({ isSelf: true, inAdminEmails: true })).toBe("self");
    expect(roleLock({ isSelf: false, inAdminEmails: true })).toBe("settings");
    expect(roleLock({ isSelf: false, inAdminEmails: false })).toBeNull();
  });
});
