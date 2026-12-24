import { describe, expect, it } from "vitest";
import { nightIcs } from "../src/shared/calendar";

const night = { id: "abc", name: "Thursday Social", venue: "Real Padel", startsAt: Date.UTC(2026, 11, 31, 20, 36), durationMin: 120, url: "https://bhpadel.app/join/ABCD" };
const unfold = (s: string) => s.replace(/\r\n /g, "");

describe("a night as a calendar file", () => {
  it("starts and ends when the night does, in UTC", () => {
    const ics = nightIcs(night, Date.UTC(2026, 11, 24));
    expect(ics).toContain("DTSTART:20261231T203600Z\r\n");
    expect(ics).toContain("DTEND:20261231T223600Z\r\n");
    expect(ics).toContain("LOCATION:Real Padel\r\n");
  });
  it("assumes 90 minutes when no length is set, and leaves out a missing venue", () => {
    const ics = nightIcs({ ...night, durationMin: null, venue: null });
    expect(ics).toContain("DTEND:20261231T220600Z\r\n");
    expect(ics).not.toContain("LOCATION");
  });
  it("can't be broken out of by a name", () => {
    const ics = unfold(nightIcs({ ...night, name: "Padel, drinks; more\r\nATTENDEE:x\\y" }));
    expect(ics).toContain("SUMMARY:Padel\\, drinks\\; more\\nATTENDEE:x\\\\y\r\n");
    expect(ics).not.toMatch(/^ATTENDEE/m);
  });
  it("folds long lines to 75 bytes without losing anything", () => {
    const name = "Pádel 🎾 ".repeat(20).trim();
    const ics = nightIcs({ ...night, name });
    for (const l of ics.split("\r\n")) expect(new TextEncoder().encode(l).length).toBeLessThanOrEqual(75);
    expect(unfold(ics)).toContain(`SUMMARY:${name}\r\n`);
  });
});
