import { describe, expect, it } from "vitest";
import {
  cleanParam,
  dueForAutoReminder,
  greetingName,
  nextStatus,
  profileReminderTargets,
  profileReminderText,
  reminderTargets,
  templateMessage,
  waRecipient,
  whenText,
  type WaCandidate,
} from "../src/shared/whatsapp";
import { autoRemindHours, registerNumber, sendTemplate, statusUpdates, validSignature } from "../src/worker/lib/whatsapp";
import type { Env } from "../src/worker/env";

const env = { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "123" } as Env;

describe("WhatsApp phone numbers", () => {
  it("sends to the stored number as digits with the country code", () => {
    expect(waRecipient("+15129923681")).toBe("15129923681");
    expect(waRecipient("+34600123456")).toBe("34600123456");
    // Saved before country codes: 10 bare digits are a US number.
    expect(waRecipient("512-992-3681")).toBe("15129923681");
    expect(waRecipient("")).toBeNull();
    expect(waRecipient(null)).toBeNull();
    expect(waRecipient("12345")).toBeNull();
  });
});

describe("message text", () => {
  it("says when in the organizer's time zone", () => {
    const t = Date.UTC(2026, 11, 18, 0, 0); // Fri 00:00 UTC = Thu 7 PM in New York
    expect(whenText(t, "America/New_York")).toBe("Thu Dec 17 at 7:00 PM");
    expect(whenText(null, "America/New_York")).toBe("game night");
    expect(whenText(t, "Not/AZone")).toBe("Thu Dec 17 at 7:00 PM");
  });

  it("greets by first name", () => {
    expect(greetingName("Deborah", "Deborah L")).toBe("Deborah");
    expect(greetingName(null, "Jordan Gutman")).toBe("Jordan");
    expect(greetingName(null, "")).toBe("there");
  });

  it("strips what Meta rejects in template values", () => {
    expect(cleanParam("Social\nMexicano")).toBe("Social Mexicano");
    expect(cleanParam("a      b")).toBe("a   b");
    expect(cleanParam("  ")).toBe("-");
  });

  it("builds the template body with the four values in order", () => {
    const m = templateMessage("15129923681", "game_reminder", ["Andrew", "Social Mexicano", "Thu Dec 17 at 7:00 PM", "https://x/join/AB"]);
    expect(m.to).toBe("15129923681");
    expect(m.template.name).toBe("game_reminder");
    expect(m.template.language.code).toBe("en_US");
    expect(m.template.components[0].parameters.map((p) => p.text)).toEqual(["Andrew", "Social Mexicano", "Thu Dec 17 at 7:00 PM", "https://x/join/AB"]);
  });
});

describe("who gets a reminder", () => {
  const p = (playerId: string, phone: string | null, status = "confirmed"): WaCandidate => ({
    playerId,
    userId: `u${playerId}`,
    name: `Player ${playerId}`,
    firstName: null,
    phone,
    status,
  });

  it("everyone in with a phone, once", () => {
    const players = [p("a", "+15550000001"), p("b", null), p("c", "+15550000003", "waitlist"), p("d", "+15550000004", "checked_in"), p("e", "+15550000005", "dropped"), p("f", "+15550000006")];
    const r = reminderTargets(players, new Set(["f"]));
    expect(r.send.map((x) => x.playerId)).toEqual(["a", "d"]);
    expect(r.noPhone.map((x) => x.playerId)).toEqual(["b"]);
    expect(r.alreadySent.map((x) => x.playerId)).toEqual(["f"]);
    expect(reminderTargets(players, new Set(["f"]), true).send.map((x) => x.playerId)).toEqual(["a", "d", "f"]);
  });

  it("one message per number even on two roster rows", () => {
    expect(reminderTargets([p("a", "+15550000001"), p("b", "+15550000001")], new Set()).send).toHaveLength(1);
  });
});

describe("the profile reminder", () => {
  const full = { firstName: "Dana", lastName: "Levi", phone: "+13055550001", dob: "1990-05-04", gender: "woman" as const, level: 2, playtomicLevel: null };
  const account = (id: string, over = {}) => ({ ...full, id, name: "Dana Levi", email: `${id}@example.com`, ...over });

  it("goes to unfinished profiles with a phone, never twice", () => {
    const accounts = [account("done"), account("a", { dob: null, level: null }), account("nophone", { phone: null }), account("sent", { dob: null, phone: "+13055550002" }), account("same", { dob: null })];
    expect(profileReminderTargets(accounts, new Set(["sent"]))).toEqual([{ userId: "a", name: "Dana Levi", first: "Dana", missing: "date of birth and level", to: "13055550001" }]);
  });
  it("skips a number that was messaged under another account", () => {
    expect(profileReminderTargets([account("b", { dob: null })], new Set(["a", "13055550001"]))).toEqual([]);
  });
  it("never lists a name we already have, and never leaves the list empty", () => {
    const [t] = profileReminderTargets([account("old", { firstName: null, lastName: null })], new Set());
    expect(t).toMatchObject({ first: "Dana", missing: "first and last name" });
  });
  it("reads as one message and sends its two values", () => {
    expect(profileReminderText("Dana", "level")).toBe(
      "Hi Dana, your BH Padel player profile is missing some details: level. We use them to put you on the right court on game night. You can add them with the button below.",
    );
    expect(templateMessage("13055550001", "finish_profile", ["Dana", "level"]).template.components[0].parameters).toHaveLength(2);
  });
});

describe("automatic reminders", () => {
  const now = Date.UTC(2026, 11, 17, 18);
  const hour = 3600_000;
  it("fires within the window before an open night, not after it starts", () => {
    expect(dueForAutoReminder({ startsAt: now + 3 * hour, status: "open" }, now, 4)).toBe(true);
    expect(dueForAutoReminder({ startsAt: now + 5 * hour, status: "open" }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: now - hour, status: "open" }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: now + hour, status: "active" }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: now + hour, status: "draft" }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: null, status: "open" }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: now + hour, status: "open", profileNight: true }, now, 4)).toBe(false);
    expect(dueForAutoReminder({ startsAt: now + hour, status: "open" }, now, 0)).toBe(false);
  });

  it("reads the hours setting, off when unset", () => {
    expect(autoRemindHours({ WHATSAPP_AUTO_REMIND_HOURS: "4" } as Env)).toBe(4);
    expect(autoRemindHours({} as Env)).toBe(0);
    expect(autoRemindHours({ WHATSAPP_AUTO_REMIND_HOURS: "nope" } as Env)).toBe(0);
  });
});

describe("delivery status", () => {
  it("only moves forward, and a late receipt doesn't undo read", () => {
    expect(nextStatus("sent", "delivered")).toBe("delivered");
    expect(nextStatus("read", "delivered")).toBeNull();
    expect(nextStatus("delivered", "failed")).toBe("failed");
    expect(nextStatus("read", "failed")).toBeNull();
    expect(nextStatus("failed", "read")).toBeNull();
    expect(nextStatus("sent", "something_new")).toBeNull();
  });

  it("reads statuses out of Meta's webhook payload", () => {
    const payload = {
      object: "whatsapp_business_account",
      entry: [{ id: "waba", changes: [{ field: "messages", value: { statuses: [{ id: "wamid.1", status: "delivered" }, { id: "wamid.2", status: "read" }] } }] }],
    };
    expect(statusUpdates(payload).map((s) => s.id)).toEqual(["wamid.1", "wamid.2"]);
    expect(statusUpdates({})).toEqual([]);
  });
});

describe("sending", () => {
  it("posts the template to Meta and returns the message id", async () => {
    let seen: { url: string; init: RequestInit } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ messages: [{ id: "wamid.ok" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await sendTemplate(env, "15550000001", "game_reminder", ["A", "B", "C", "D"], fetcher);
    expect(r).toEqual({ ok: true, waId: "wamid.ok" });
    expect(seen!.url).toBe("https://graph.facebook.com/v23.0/123/messages");
    expect((seen!.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("a missing template is tried in both English codes, then fails with Meta's reason", async () => {
    let calls = 0;
    const fetcher = (async () => {
      calls++;
      return new Response(JSON.stringify({ error: { code: 132001, message: "Template name does not exist in the translation" } }), { status: 404 });
    }) as unknown as typeof fetch;
    const r = await sendTemplate(env, "15550000001", "game_reminder", ["A", "B", "C", "D"], fetcher);
    expect(r).toEqual({ ok: false, error: "132001: Template name does not exist in the translation" });
    expect(calls).toBe(2); // once in en_US, once in plain "en", no retries
  });

  it("does nothing until WhatsApp is connected", async () => {
    const r = await sendTemplate({} as Env, "15550000001", "game_reminder", ["A", "B", "C", "D"]);
    expect(r.ok).toBe(false);
  });
});

describe("webhook signature", () => {
  it("accepts Meta's HMAC of the raw body and rejects anything else", async () => {
    const body = '{"entry":[]}';
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("shh"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
    const hex = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
    expect(await validSignature("shh", body, `sha256=${hex}`)).toBe(true);
    expect(await validSignature("other", body, `sha256=${hex}`)).toBe(false);
    expect(await validSignature("shh", body + " ", `sha256=${hex}`)).toBe(false);
    expect(await validSignature("shh", body, null)).toBe(false);
  });
});

describe("connecting the number", () => {
  it("registers with Meta using the saved number and the PIN", async () => {
    let seen: { url: string; body: string } | null = null;
    const fetcher = (async (url: string, init: RequestInit) => {
      seen = { url, body: String(init.body) };
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await registerNumber(env, "123456", fetcher)).toEqual({ ok: true });
    expect(seen!.url).toBe("https://graph.facebook.com/v23.0/123/register");
    expect(JSON.parse(seen!.body)).toEqual({ messaging_product: "whatsapp", pin: "123456" });
  });

  it("refuses a bad PIN and passes on Meta's reason", async () => {
    expect((await registerNumber(env, "12ab")).ok).toBe(false);
    const fetcher = (async () => new Response(JSON.stringify({ error: { code: 133005, message: "Two step verification PIN Mismatch" } }), { status: 400 })) as unknown as typeof fetch;
    expect(await registerNumber(env, "654321", fetcher)).toEqual({ ok: false, error: "133005: Two step verification PIN Mismatch" });
  });
});

describe("template language", () => {
  it("falls back to plain English when the template isn't in English (US)", async () => {
    const langs: string[] = [];
    const fetcher = (async (_url: string, init: RequestInit) => {
      const lang = JSON.parse(String(init.body)).template.language.code;
      langs.push(lang);
      if (lang === "en_US") return new Response(JSON.stringify({ error: { code: 132001, error_data: { details: "template name (waitlist_spot_open) does not exist in en_US" } } }), { status: 404 });
      return new Response(JSON.stringify({ messages: [{ id: "wamid.en" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await sendTemplate(env, "15550000001", "waitlist_spot_open", ["A", "B", "C", "D"], fetcher)).toEqual({ ok: true, waId: "wamid.en" });
    expect(langs).toEqual(["en_US", "en"]);
    // Remembered: the next send goes straight to "en".
    langs.length = 0;
    await sendTemplate(env, "15550000002", "waitlist_spot_open", ["A", "B", "C", "D"], fetcher);
    expect(langs).toEqual(["en"]);
  });

  it("reports Meta's error when neither language has the template", async () => {
    const fetcher = (async () => new Response(JSON.stringify({ error: { code: 132001, error_data: { details: "template name (payment_reminder) does not exist in en" } } }), { status: 404 })) as unknown as typeof fetch;
    expect(await sendTemplate(env, "15550000001", "payment_reminder", ["A", "B", "C", "D"], fetcher)).toEqual({ ok: false, error: "132001: template name (payment_reminder) does not exist in en" });
  });
});
