import { describe, expect, it } from "vitest";
import { nightsText, placesAfter } from "../src/shared/joinRequests";
import { promotable } from "../src/shared/newbieCap";
import { myRequestOn, needsApproval, requestEmail } from "../src/worker/lib/joinRequests";
import { MAX_A_DAY, tooMany, whatsappState } from "../src/worker/lib/whatsappCheck";
import { nightEmail } from "../src/worker/lib/nightEmails";

const night = { approval: true, profileNight: false };

describe("asking to join", () => {
  it("a sign-up night never needs approval", () => {
    expect(needsApproval(night)).toBe(true);
    expect(needsApproval({ ...night, profileNight: true })).toBe(false);
  });

  it("with approval switched off, waiting is over but a no stays a no", () => {
    expect(myRequestOn(night, "pending")).toBe("pending");
    expect(myRequestOn({ ...night, approval: false }, "pending")).toBeNull();
    expect(myRequestOn({ ...night, approval: false }, "declined")).toBe("declined");
    expect(myRequestOn(night, "approved")).toBeNull();
  });

  it("one person leaving lets one in, even when the organizer kept more waiting with room to spare", () => {
    const roster = [
      ...[1, 2, 3].map((joinedAt) => ({ status: "confirmed", joinedAt })),
      ...[4, 5, 6].map((joinedAt) => ({ status: "waitlist", joinedAt })),
    ];
    expect(promotable(roster, placesAfter(true, 12, 3, 1), null).map((p) => p.joinedAt)).toEqual([4]);
    expect(promotable(roster, placesAfter(true, 12, 3, 0), null)).toEqual([]);
    expect(promotable(roster, placesAfter(false, 12, 3, 1), null)).toHaveLength(3);
    expect(placesAfter(true, 4, 4, 1)).toBe(4);
  });

  it("the approval email leads straight to paying, or to the night when it's free", () => {
    const facts = { first: "Dana", night: "Social Mexicano", when: "Thu Jan 7 at 8:00 PM", venue: null, link: "https://bhpadel.app/join/ABCD2345", appUrl: "https://bhpadel.app" };
    const mail = nightEmail("approved", { ...facts, due: { amountCents: 3600, memo: "DanaL 0107 BH PADEL" } });
    expect(mail.subject).toBe("You're approved for Thu Jan 7");
    expect(mail.text).toContain("Confirm your spot: https://bhpadel.app/join/ABCD2345");
    expect(nightEmail("approved", facts).text).not.toMatch(/Pay|Confirm/);
  });

  it("the organizer's email says who, their level and whether they've played", () => {
    const mail = requestEmail({ name: "Dana L.", level: "Beginner", nights: 0, night: "<Open>", when: "game night", link: "https://x", appUrl: "https://bhpadel.app" });
    expect(mail.text).toContain("Level: Beginner\nPlayed with us: First night");
    expect(mail.text).not.toContain("When:");
    expect(mail.html).not.toContain("<Open>");
    expect(nightsText(1)).toBe("1 night");
  });

  it("WhatsApp counts as confirmed only for the number they tapped the link on", () => {
    expect(whatsappState("+13055550101", "13055550101", undefined)).toBe("confirmed");
    expect(whatsappState("+13055550101", null, "13055550101")).toBe("sent");
    expect(whatsappState("+13055550199", "13055550101", "13055550101")).toBe("changed");
    expect(whatsappState("+13055550101", null, undefined)).toBeNull();
    expect(whatsappState(null, null, undefined)).toBeNull();
  });

  it("sends one link a minute at most, and a few a day", () => {
    const at = 1e12;
    expect(tooMany([], at)).toBeNull();
    expect(tooMany([at - 30_000], at)).toMatch(/minute/);
    expect(tooMany([at - 90_000], at)).toBeNull();
    expect(tooMany(Array.from({ length: MAX_A_DAY }, (_, i) => at - (i + 2) * 60_000), at)).toMatch(/today/);
    expect(tooMany([1, 2, 3].map((d) => at - d * 25 * 3600_000), at)).toBeNull();
  });
});
