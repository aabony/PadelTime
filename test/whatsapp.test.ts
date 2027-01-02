import { describe, expect, it } from "vitest";
import {
  cleanParam,
  dueAutoReminder,
  autoReminderAt,
  parseClock,
  zonedInstant,
  greetingName,
  nameStep,
  nextStatus,
  reminderTargets,
  saysTwoHours,
  templateMessage,
  waRecipient,
  whenText,
  withoutOff,
  type WaCandidate,
} from "../src/shared/whatsapp";
import { autoReminderTimes, numberName, registerNumber, sendStartsSoon, sendTemplate, statusUpdates, validSignature } from "../src/worker/lib/whatsapp";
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

describe("the number's name", () => {
  const meta = (change: [number, object]) =>
    (async (u: string) => {
      const [status, body] = u.endsWith("/123?fields=verified_name") ? [200, { verified_name: "Old Name" }] : change;
      return new Response(JSON.stringify(body), { status: status as number });
    }) as unknown as typeof fetch;

  it("reads the name shown and the change Meta holds", async () => {
    expect(await numberName(env, meta([200, { new_display_name: "New", new_name_status: "APPROVED" }]))).toEqual({ name: "Old Name", newName: "New", newStatus: "APPROVED" });
    // Meta refusing the second question keeps the first answer.
    expect(await numberName(env, meta([400, { error: { code: 100 } }]))).toEqual({ name: "Old Name", newName: null, newStatus: null });
  });

  it("offers the PIN only when it can help", () => {
    const step = (newStatus: string | null, newName: string | null = "New") => nameStep({ name: "Old", newName, newStatus }, "New").apply;
    expect(["APPROVED", "AVAILABLE_WITHOUT_REVIEW", null].map((s) => step(s))).toEqual([true, true, true]);
    expect(["PENDING_REVIEW", "DECLINED", "EXPIRED"].map((s) => step(s))).toEqual([false, false, false]);
    expect(nameStep({ name: "Old", newName: "Other", newStatus: "DECLINED" }, "New").text).toMatch(/no change to New/);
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

describe("day-before and morning-of reminders", () => {
  const tz = "America/New_York";
  const times = { dayBefore: 18 * 60, morning: 9 * 60, twoHours: false, timeZone: tz };
  const at = (iso: string) => Date.parse(iso);
  // Thu Jan 7 2027, 7 PM in New York (EST, UTC-5).
  const night = { startsAt: at("2027-01-08T00:00:00Z"), status: "open" };

  it("turns a local time into the right instant, daylight saving included", () => {
    expect(zonedInstant(2027, 1, 6, 18 * 60, tz)).toBe(at("2027-01-06T23:00:00Z"));
    expect(zonedInstant(2027, 7, 8, 9 * 60, tz)).toBe(at("2027-07-08T13:00:00Z"));
    // The morning clocks go forward (Mar 14 2027), and the evening before.
    expect(zonedInstant(2027, 3, 14, 9 * 60, tz)).toBe(at("2027-03-14T13:00:00Z"));
    expect(zonedInstant(2027, 3, 13, 18 * 60, tz)).toBe(at("2027-03-13T23:00:00Z"));
  });

  it("sends the day-before one from 6 PM until 10 PM the evening before", () => {
    expect(dueAutoReminder(night, at("2027-01-06T22:45:00Z"), times)).toBeNull(); // 5:45 PM Wed
    expect(dueAutoReminder(night, at("2027-01-06T23:00:00Z"), times)).toEqual({
      kind: "reminder_day_before",
      since: at("2027-01-06T23:00:00Z"),
    });
    // Signed up at 9:30 PM: still gets it.
    expect(dueAutoReminder(night, at("2027-01-07T02:30:00Z"), times)?.kind).toBe("reminder_day_before");
    // After 10 PM nothing goes out overnight.
    expect(dueAutoReminder(night, at("2027-01-07T03:00:00Z"), times)).toBeNull();
    expect(dueAutoReminder(night, at("2027-01-07T08:00:00Z"), times)).toBeNull(); // 3 AM
  });

  it("sends the morning one from 9 AM until an hour before the start", () => {
    expect(dueAutoReminder(night, at("2027-01-07T13:45:00Z"), times)).toBeNull(); // 8:45 AM
    expect(dueAutoReminder(night, at("2027-01-07T14:00:00Z"), times)).toEqual({
      kind: "reminder_morning",
      since: at("2027-01-07T14:00:00Z"),
    });
    // Signed up at 4 PM on the day: gets the morning one then.
    expect(dueAutoReminder(night, at("2027-01-07T21:00:00Z"), times)?.kind).toBe("reminder_morning");
    expect(dueAutoReminder(night, at("2027-01-07T23:00:00Z"), times)).toBeNull(); // 6 PM: too late
    expect(dueAutoReminder(night, at("2027-01-08T00:30:00Z"), times)).toBeNull(); // started
  });

  it("works across a month end and in summer time", () => {
    // Mon Mar 1 2027, 7 PM EST: the evening before is Feb 28.
    const march = { startsAt: at("2027-03-02T00:00:00Z"), status: "open" };
    expect(dueAutoReminder(march, at("2027-02-28T23:10:00Z"), times)?.kind).toBe("reminder_day_before");
    // Thu Jul 8 2027, 7 PM EDT: 9 AM is 13:00 UTC.
    const july = { startsAt: at("2027-07-08T23:00:00Z"), status: "checkin" };
    expect(dueAutoReminder(july, at("2027-07-08T12:50:00Z"), times)).toBeNull();
    expect(dueAutoReminder(july, at("2027-07-08T13:00:00Z"), times)?.kind).toBe("reminder_morning");
  });

  it("an early game skips the morning one once it's within the hour", () => {
    // 10:30 AM game: the morning one goes at 9 AM, but not at 9:30.
    const early = { startsAt: at("2027-01-07T15:30:00Z"), status: "open" };
    expect(dueAutoReminder(early, at("2027-01-07T14:00:00Z"), times)?.kind).toBe("reminder_morning");
    expect(dueAutoReminder(early, at("2027-01-07T14:30:00Z"), times)).toBeNull();
    // 9:30 AM game: no morning one at all.
    const earlier = { startsAt: at("2027-01-07T14:30:00Z"), status: "open" };
    expect(dueAutoReminder(earlier, at("2027-01-07T14:00:00Z"), times)).toBeNull();
  });

  it("never for sign-up nights, cancelled or finished nights, or nights with no time", () => {
    const t = at("2027-01-06T23:30:00Z");
    expect(dueAutoReminder({ ...night, profileNight: true }, t, times)).toBeNull();
    expect(dueAutoReminder({ ...night, status: "cancelled" }, t, times)).toBeNull();
    expect(dueAutoReminder({ ...night, status: "complete" }, t, times)).toBeNull();
    expect(dueAutoReminder({ ...night, status: "active" }, t, times)).toBeNull();
    expect(dueAutoReminder({ ...night, startsAt: null }, t, times)).toBeNull();
  });

  it("each one can be switched off", () => {
    expect(dueAutoReminder(night, at("2027-01-06T23:30:00Z"), { ...times, dayBefore: null })).toBeNull();
    expect(dueAutoReminder(night, at("2027-01-07T14:30:00Z"), { ...times, morning: null })).toBeNull();
  });

  it("reads the times from the settings", () => {
    expect(parseClock("18:00")).toBe(1080);
    expect(parseClock("9:30")).toBe(570);
    expect(parseClock("off")).toBeNull();
    expect(parseClock("")).toBeNull();
    expect(parseClock("25:00")).toBeNull();
    expect(autoReminderTimes({ ...env, WHATSAPP_REMIND_DAY_BEFORE: "18:00", WHATSAPP_REMIND_MORNING: "off" } as Env)).toEqual({
      dayBefore: 1080,
      morning: null,
      twoHours: false,
      timeZone: tz,
    });
    expect(autoReminderTimes(env)).toEqual({ dayBefore: null, morning: null, twoHours: false, timeZone: tz });
  });
});

describe("the two-hour reminder", () => {
  const times = { dayBefore: 18 * 60, morning: 9 * 60, twoHours: true, timeZone: "America/New_York" };
  const at = (iso: string) => Date.parse(iso);
  const MIN = 60_000;
  // Thu Jan 7 2027, 7 PM in New York.
  const start = at("2027-01-08T00:00:00Z");
  const night = { startsAt: start, status: "open" };
  const kinds = (s: number, off: Parameters<typeof withoutOff>[1] = []) => autoReminderAt(s, times, off).map((r) => r.kind);

  it("goes two hours before, until an hour before", () => {
    expect(dueAutoReminder(night, start - 121 * MIN, times)?.kind).toBe("reminder_morning");
    expect(dueAutoReminder(night, start - 120 * MIN, times)).toEqual({ kind: "reminder_two_hours", since: start - 120 * MIN });
    expect(dueAutoReminder(night, start - 61 * MIN, times)?.kind).toBe("reminder_two_hours");
    expect(dueAutoReminder(night, start - 60 * MIN, times)).toBeNull();
    expect(dueAutoReminder({ ...night, status: "cancelled" }, start - 90 * MIN, times)).toBeNull();
    expect(dueAutoReminder({ ...night, profileNight: true }, start - 90 * MIN, times)).toBeNull();
  });

  it("replaces the morning one before 1 PM, unless it's switched off", () => {
    const eleven = at("2027-01-07T16:00:00Z");
    const nine = at("2027-01-07T14:00:00Z");
    expect(kinds(start)).toEqual(["reminder_day_before", "reminder_morning", "reminder_two_hours"]);
    expect(kinds(at("2027-01-07T18:00:00Z"))).toContain("reminder_morning"); // 1 PM
    expect(kinds(at("2027-01-07T17:30:00Z"))).not.toContain("reminder_morning"); // 12:30 PM
    const early = { startsAt: at("2027-01-07T17:30:00Z"), status: "open" };
    expect(dueAutoReminder(early, nine, times)).toBeNull();
    expect(kinds(eleven, ["reminder_two_hours"])).toEqual(["reminder_day_before", "reminder_morning", "reminder_two_hours"]);
    expect(dueAutoReminder({ startsAt: eleven, status: "open" }, nine, withoutOff(times, ["reminder_two_hours"]))?.kind).toBe("reminder_morning");
  });

  it("says 2 hours only when it's about two hours", () => {
    const since = start - 120 * MIN;
    expect(saysTwoHours("reminder_two_hours", since, since + 15 * MIN)).toBe(true);
    expect(saysTwoHours("reminder_two_hours", since, since + 30 * MIN)).toBe(false);
    expect(saysTwoHours("reminder_morning", since, since)).toBe(false);
  });

  const send = async (reply: (template: string) => [number, unknown]) => {
    const sent: unknown[] = [];
    const logged: { kind: string; status: string }[] = [];
    const fetcher = (async (_url: string, init: RequestInit) => {
      const t = JSON.parse(String(init.body)).template;
      const [status, body] = reply(t.name);
      if (status === 200) sent.push([t.name, t.components[0].parameters.map((p: { text: string }) => p.text)]);
      return new Response(JSON.stringify(body), { status });
    }) as unknown as typeof fetch;
    const db = { insert: () => ({ values: async (v: { kind: string; status: string }) => void logged.push({ kind: v.kind, status: v.status }) }) } as unknown as Parameters<typeof sendStartsSoon>[1];
    const player = { playerId: "p1", userId: "u1", name: "Dana K", firstName: "Dana", phone: "+13055550001", to: "13055550001", status: "confirmed" };
    await sendStartsSoon(env, db, { id: "n1", name: "Social Mexicano", startsAt: start, inviteCode: "ABC" }, [player], "https://bhpadel.app", fetcher);
    return { sent, logged };
  };
  const ok: [number, unknown] = [200, { messages: [{ id: "wamid.1" }] }];

  it("sends its own wording, with the time only", async () => {
    expect(await send(() => ok)).toEqual({
      sent: [["game_starts_soon", ["Dana", "Social Mexicano", "7:00 PM", "https://bhpadel.app/join/ABC"]]],
      logged: [{ kind: "reminder_two_hours", status: "sent" }],
    });
  });

  it("sends the plain game reminder until Meta approves it, or if it's paused", async () => {
    for (const code of [132001, 132015]) {
      const r = await send((name) => (name === "game_starts_soon" ? [400, { error: { code, message: "no" } }] : ok));
      expect(r.sent).toEqual([["game_reminder", ["Dana", "Social Mexicano", "Thu Jan 7 at 7:00 PM", "https://bhpadel.app/join/ABC"]]]);
      expect(r.logged).toEqual([{ kind: "reminder_two_hours", status: "sent" }]);
    }
  });

  it("doesn't message twice over any other problem", async () => {
    const r = await send(() => [400, { error: { code: 131026, message: "Undeliverable" } }]);
    expect(r).toEqual({ sent: [], logged: [{ kind: "reminder_two_hours", status: "failed" }] });
  });

  it("is switched on in the settings", () => {
    expect(autoReminderTimes({ ...env, WHATSAPP_REMIND_TWO_HOURS: "on" } as Env).twoHours).toBe(true);
    expect(autoReminderTimes({ ...env, WHATSAPP_REMIND_TWO_HOURS: "off" } as Env).twoHours).toBe(false);
  });
});
