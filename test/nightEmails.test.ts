import { describe, expect, it } from "vitest";
import { nightEmail, type NightEmailFacts } from "../src/worker/lib/nightEmails";

const facts: NightEmailFacts = {
  first: "Dana",
  night: "Social Mexicano",
  when: "Thu Jan 7 at 8:00 PM",
  venue: null,
  link: "https://bhpadel.app/join/ABCD2345",
  appUrl: "https://bhpadel.app",
};
const due = { amountCents: 3600, memo: "DanaL 0107 BH PADEL" };

describe("nightEmail", () => {
  it("signed up: the price, the memo and a way to pay", () => {
    const mail = nightEmail("signed_up", { ...facts, due });
    expect(mail.subject).toBe("You're in for Thu Jan 7");
    for (const part of [mail.text, mail.html]) {
      expect(part).toContain("Pay $36");
      expect(part).toContain("DanaL 0107 BH PADEL");
      expect(part).toContain(facts.link);
    }
  });

  it("signed up with nothing to pay: no price, no Pay button", () => {
    const mail = nightEmail("signed_up", facts);
    expect(mail.text).not.toMatch(/Pay|Price|Memo/);
    expect(mail.html).toContain("See the night");
  });

  it("waitlisted: their place, and no price", () => {
    const mail = nightEmail("waitlisted", { ...facts, place: 3 });
    expect(mail.subject).toBe("You're #3 in line for Thu Jan 7");
    expect(mail.text).not.toContain("$");
  });

  it("payment confirmed: the amount and how, and no 'see you' once the night is over", () => {
    const paid = { amountCents: 800, method: "zelle" as const };
    const mail = nightEmail("payment_confirmed", { ...facts, paid });
    expect(mail.subject).toBe("We got your $8 for Thu Jan 7");
    expect(mail.text).toContain("Paid: $8 with Zelle");
    expect(mail.text).toContain("See you on court.");
    expect(nightEmail("payment_confirmed", { ...facts, paid, past: true }).text).not.toContain("See you on court.");
  });

  it("escapes what people typed", () => {
    const mail = nightEmail("off_waitlist", { ...facts, first: "<b>D</b>", night: `<img src=x onerror="1">` });
    expect(mail.html).not.toContain("<b>D</b>");
    expect(mail.html).not.toContain("<img src=x");
  });
});
