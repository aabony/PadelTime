import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { mayTextAt, newGameText, notifyLabel, textStatus, textTargets, type TextCandidate } from "../src/shared/gameTexts";
import { readExtras } from "../src/shared/profileExtras";
import { announceBlocked, sendText, textsConfig, validTwilioSignature } from "../src/worker/lib/gameTexts";
import type { Env } from "../src/worker/env";

const NY = "America/New_York";
const person = (over: Partial<TextCandidate> = {}): TextCandidate => ({ id: "a", name: "Ana", phone: "+13055550123", phoneVerified: true, gameTexts: true, ...over });

describe("who gets a text about a new game", () => {
  const ids = (people: TextCandidate[], skip: string[] = []) => textTargets(people, new Set(skip)).map((p) => p.id);
  it("only people who said yes, on a confirmed US number", () => {
    expect(ids([person()])).toEqual(["a"]);
    for (const over of [{ gameTexts: null }, { gameTexts: false }, { phoneVerified: false }, { phone: null }, { phone: "+34600111222" }]) expect(ids([person(over)])).toEqual([]);
  });
  it("not someone already in the game or told, and one number once", () => {
    expect(ids([person()], ["a"])).toEqual([]);
    expect(ids([person(), person({ id: "b" })])).toEqual(["a"]);
  });
});

it("lists the ways someone picked", () => {
  expect(notifyLabel({ gameWhatsapp: true, gameTexts: null, gameEmail: true, gameEmailConfirmed: true })).toBe("WhatsApp, Email");
  expect(notifyLabel({ gameWhatsapp: null, gameTexts: true, gameEmail: true, gameEmailConfirmed: false })).toBe("SMS, Email (not confirmed)");
  expect(notifyLabel({ gameWhatsapp: null, gameTexts: false, gameEmail: null, gameEmailConfirmed: false })).toBe("");
});

describe("the text", () => {
  const link = "https://bhpadel.app/join/ABCD2345";
  it("says who, what, when, where, and how to stop, in one text", () => {
    const t = newGameText({ name: "Social Mexicano", when: "Thu Jan 14 at 8:00 PM", venue: "Padel X" }, link);
    expect(t).toBe(`BH Padel: new game! Social Mexicano, Thu Jan 14 at 8:00 PM, Padel X. Save your spot: ${link} Reply STOP to stop.`);
    expect(t.length).toBeLessThanOrEqual(160);
  });
  it("keeps to plain letters", () => {
    const t = newGameText({ name: "🎾 Andrés’ night", when: "", venue: null }, link);
    expect(t).toContain("new game! Andres' night. Save");
    expect(t).toMatch(/^[\x20-\x7e]+$/);
  });
});

it("only goes out from 8 AM to 8 PM in Miami, for an open game still to come", () => {
  expect(mayTextAt(Date.parse("2027-01-10T12:59:00Z"), NY)).toBe(false);
  expect(mayTextAt(Date.parse("2027-01-10T13:00:00Z"), NY)).toBe(true);
  expect(mayTextAt(Date.parse("2027-01-11T00:59:00Z"), NY)).toBe(true);
  expect(mayTextAt(Date.parse("2027-01-11T01:00:00Z"), NY)).toBe(false);
  const noon = Date.parse("2027-01-10T17:00:00Z");
  const night = { status: "open", profileNight: false, startsAt: noon + 86400000 };
  expect(announceBlocked(night, noon, NY)).toBeNull();
  for (const over of [{ status: "draft" }, { status: "cancelled" }, { profileNight: true }, { startsAt: null }, { startsAt: noon - 1 }]) expect(announceBlocked({ ...night, ...over }, noon, NY)).not.toBeNull();
});

it("the answer has to be a clear yes or no, and nothing means nothing changes", () => {
  expect(readExtras({ gameTexts: true })).toEqual({ ok: true, extras: { gameTexts: true } });
  expect(readExtras({ gameTexts: "yes" }).ok).toBe(false);
  expect(readExtras({ gameWhatsapp: true, gameEmail: false })).toEqual({ ok: true, extras: { gameWhatsapp: true, gameEmail: false } });
  expect(readExtras({})).toEqual({ ok: true, extras: {} });
});

it("reads Twilio's statuses", () => {
  expect(["queued", "sent", "delivered", "undelivered", "failed"].map(textStatus)).toEqual([null, "sent", "delivered", "failed", "failed"]);
});

describe("Twilio", () => {
  const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_MESSAGING_SERVICE_SID: "MG1" } as Env;
  it("is off without the Messaging Service, even with sign-in codes set up", () => {
    expect(textsConfig({ ...env, TWILIO_MESSAGING_SERVICE_SID: undefined, TWILIO_VERIFY_SERVICE_SID: "VA1" })).toBeNull();
  });
  it("sends through the Messaging Service, and reports why it couldn't", async () => {
    let form = new URLSearchParams();
    const answer = (status: number, body: unknown) => (async (_: string, init: RequestInit) => ((form = new URLSearchParams(String(init.body))), new Response(JSON.stringify(body), { status }))) as unknown as typeof fetch;
    expect(await sendText(textsConfig(env)!, "+13055550123", "hi", "https://x/s", answer(201, { sid: "SM1" }))).toEqual({ ok: true, sid: "SM1" });
    expect(Object.fromEntries(form)).toEqual({ To: "+13055550123", MessagingServiceSid: "MG1", Body: "hi", StatusCallback: "https://x/s" });
    expect(await sendText(textsConfig(env)!, "+13055550123", "hi", null, answer(400, { code: 21610, message: "unsubscribed" }))).toEqual({ ok: false, error: "21610: unsubscribed", code: 21610 });
    const silent = (async () => { throw new Error("timeout"); }) as unknown as typeof fetch;
    expect(await sendText(textsConfig(env)!, "+13055550123", "hi", null, silent)).toEqual({ ok: false, unsure: true, error: "timeout" });
  });
  it("only believes updates Twilio signed", async () => {
    const url = "https://bhpadel.app/api/texts/status?m=x";
    const form = { MessageStatus: "delivered", MessageSid: "SM1" };
    const good = createHmac("sha1", "t").update(`${url}MessageSidSM1MessageStatusdelivered`).digest("base64");
    expect(await validTwilioSignature("t", url, form, good)).toBe(true);
    expect(await validTwilioSignature("t", url, { ...form, MessageStatus: "failed" }, good)).toBe(false);
    for (const bad of [undefined, "", "%%"]) expect(await validTwilioSignature("t", url, form, bad)).toBe(false);
  });
});
