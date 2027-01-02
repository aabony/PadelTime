import { describe, expect, it } from "vitest";
import { accountText } from "../src/shared/gameTexts";
import { isPref, parseNotify, wants } from "../src/shared/notify";
import { normalizeRemindDays, paymentRemindAt } from "../src/shared/reminders";
import { reminderTargets, type WaCandidate } from "../src/shared/whatsapp";
import { nightEmail, topicOf } from "../src/worker/lib/nightEmails";

const at = (iso: string) => Date.parse(iso);
const NY = "America/New_York";
const person = (id: string, more: Partial<WaCandidate> = {}): WaCandidate => ({
  playerId: id, userId: id, name: id, firstName: null, phone: `+1305555000${id}`, status: "confirmed", phoneVerified: true, email: `${id}@test.com`, notify: {}, ...more,
});

describe("what someone lets us send", () => {
  it("is WhatsApp and email until they say otherwise, and SMS only after a yes", () => {
    expect([wants({}, "status", "whatsapp"), wants({}, "payments", "email"), wants({}, "status", "sms")]).toEqual([true, true, false]);
    expect(wants({ status_sms: true, payments_email: false }, "status", "sms")).toBe(true);
    expect(wants({ payments_email: false }, "payments", "email")).toBe(false);
  });
  it("reads what's stored, whatever it is", () => {
    expect(parseNotify('{"status_email":false}')).toEqual({ status_email: false });
    for (const bad of [null, "", "junk", "null"]) expect(parseNotify(bad)).toEqual({});
  });
  it("only takes switches that exist", () => {
    expect(isPref("status", "sms")).toBe(true);
    expect(isPref("reminders", "email")).toBe(false);
    expect(isPref("x') --", "sms")).toBe(false);
  });
});

describe("who a payment reminder reaches, and how", () => {
  const all = ["whatsapp", "sms", "email"] as const;
  const go = (p: WaCandidate) => reminderTargets([p], new Set(), false, "payments", all);
  it("goes out every way they have on", () => {
    expect(Object.keys(go(person("1")).send[0].ways)).toEqual(["whatsapp", "email"]);
    expect(Object.keys(go(person("1", { notify: { payments_sms: true, payments_whatsapp: false } })).send[0].ways)).toEqual(["sms", "email"]);
    expect(go(person("1", { phone: null })).send[0].ways).toEqual({ email: "1@test.com" });
  });
  it("texts confirmed US numbers only", () => {
    const sms = { payments_sms: true };
    expect(go(person("1", { notify: sms, phoneVerified: false })).send[0].ways.sms).toBeUndefined();
    expect(go(person("1", { notify: sms, phone: "+972501234567" })).send[0].ways.sms).toBeUndefined();
  });
  it("tells switched off from can't be reached", () => {
    const off = go(person("1", { notify: { payments_whatsapp: false, payments_email: false } }));
    expect([off.send.length, off.off.length, off.noPhone.length]).toEqual([0, 1, 0]);
    const lost = go(person("1", { phone: null, email: null }));
    expect([lost.send.length, lost.off.length, lost.noPhone.length]).toEqual([0, 0, 1]);
  });
  it("leaves game reminders to their own switch", () => {
    const players = [person("1", { notify: { reminders_whatsapp: false } }), person("2", { notify: { payments_whatsapp: false } })];
    expect(reminderTargets(players, new Set()).send.map((p) => p.playerId)).toEqual(["2"]);
  });
});

describe("when the payment reminder goes out", () => {
  const night = (startsAt: string | null, paymentRemindDays = 2, priceCents: number | null = 3600) => ({ startsAt: startsAt && at(startsAt), paymentRemindDays, priceCents, profileNight: false }) as Parameters<typeof paymentRemindAt>[0];
  it("is that many days before, at the game's own time", () => {
    expect(paymentRemindAt(night("2027-01-08T00:00:00Z"), NY)).toBe(at("2027-01-06T00:00:00Z"));
    expect(paymentRemindAt(night("2027-01-08T00:00:00Z", 7), NY)).toBe(at("2027-01-01T00:00:00Z"));
    // Clocks go forward on Mar 14: still 7 PM.
    expect(paymentRemindAt(night("2027-03-15T23:00:00Z"), NY)).toBe(at("2027-03-14T00:00:00Z"));
  });
  it("keeps to the daytime", () => {
    expect(paymentRemindAt(night("2027-01-08T12:00:00Z"), NY)).toBe(at("2027-01-05T14:00:00Z") + 86400_000); // 7 AM game: 9 AM
    expect(paymentRemindAt(night("2027-01-08T03:00:00Z"), NY)).toBe(at("2027-01-06T01:00:00Z")); // 10 PM game: 8 PM
  });
  it("doesn't on a free game, without a date, or when it's off", () => {
    expect(paymentRemindAt(night("2027-01-08T00:00:00Z", 2, null), NY)).toBeNull();
    expect(paymentRemindAt(night(null), NY)).toBeNull();
    expect(paymentRemindAt(night("2027-01-08T00:00:00Z", 0), NY)).toBeNull();
  });
  it("is 2 days unless a listed number is picked", () => {
    expect([undefined, 2.5, 30, "3", 0, 7].map(normalizeRemindDays)).toEqual([2, 2, 2, 2, 0, 7]);
  });
});

it("the emails carry the way to their settings, and belong to a switch", () => {
  const mail = nightEmail("payment_reminder", { first: "Dana", night: "Social Mexicano", when: "Thu Jan 7 at 8:00 PM", venue: null, link: "https://bhpadel.app/join/A", appUrl: "https://bhpadel.app", due: { amountCents: 3600, memo: "DanaL 0107 BH PADEL" } });
  for (const part of [mail.text, mail.html]) for (const words of ["Pay $36", "DanaL 0107 BH PADEL", "https://bhpadel.app/app/notifications"]) expect(part).toContain(words);
  expect([topicOf("payment_reminder"), topicOf("payment_confirmed"), topicOf("approved"), topicOf("partner_asked")]).toEqual(["payments", "payments", "status", "status"]);
});

it("texts stay plain and say how to stop", () => {
  const text = accountText("approved", { name: "Social “Mexicano” 🎾", when: "Thu Jan 7 at 8:00 PM" }, "https://bhpadel.app/join/A");
  expect(text).toBe(`BH Padel: you're approved for Social "Mexicano", Thu Jan 7 at 8:00 PM. Your spot and how to pay: https://bhpadel.app/join/A Reply STOP to stop.`);
});
