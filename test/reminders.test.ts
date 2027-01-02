import { describe, expect, it } from "vitest";
import { dueNow, kindsFor, parseOff, scheduleProblem } from "../src/shared/reminders";
import { autoReminderAt } from "../src/shared/whatsapp";
import { sendReminder, type Audience } from "../src/worker/lib/reminders";
import type { DB, SessionRow } from "../src/worker/lib/detail";
import type { Env } from "../src/worker/env";

const at = (iso: string) => Date.parse(iso);
const HOUR = 3600_000;
const start = at("2027-01-08T00:00:00Z"); // Thu Jan 7, 7 PM in New York
const now = at("2027-01-04T15:00:00Z");

describe("planning a reminder", () => {
  it("takes a time ahead of now and before the game", () => {
    expect(scheduleProblem("game_reminder", start - 48 * HOUR, now, start, [])).toBeNull();
    expect(scheduleProblem("game_reminder", now - 1, now, start, [])).toMatch(/hasn't passed/);
    expect(scheduleProblem("game_reminder", start, now, start, [])).toMatch(/before the game/);
    expect(scheduleProblem("game_reminder", start - HOUR, now, null, [])).toMatch(/date and time first/);
    expect(scheduleProblem("game_reminder", NaN, now, start, [])).toMatch(/Pick a date/);
  });

  it("refuses a second game reminder within the hour, automatic ones included, but not another kind", () => {
    const evening = at("2027-01-06T23:00:00Z");
    const auto = [{ kind: "reminder_day_before" as const, at: evening }];
    expect(scheduleProblem("game_reminder", evening - HOUR / 2, now, start, auto)).toMatch(/within an hour/);
    expect(scheduleProblem("game_reminder", evening - HOUR, now, start, auto)).toBeNull();
    expect(scheduleProblem("payment_reminder", evening, now, start, auto)).toBeNull();
    expect(scheduleProblem("payment_reminder", evening, now, start, [{ kind: "payment_reminder", at: evening }])).toMatch(/within an hour/);
  });

  it("offers what fits the night", () => {
    expect(kindsFor({ priceCents: 3600, profileNight: false })).toEqual(["game_reminder", "payment_reminder", "finish_profile"]);
    expect(kindsFor({ priceCents: null, profileNight: false })).toEqual(["game_reminder", "finish_profile"]);
    expect(kindsFor({ priceCents: null, profileNight: true })).toEqual(["finish_profile"]);
  });
});

describe("sending a planned reminder", () => {
  const night = { status: "open", startsAt: start };
  const planned = start - 24 * HOUR;
  it("goes once its time comes", () => {
    expect(dueNow(planned, planned - 1, night)).toBe("wait");
    expect(dueNow(planned, planned + 10 * 60_000, night)).toBe("send");
  });
  it("is dropped when it's too late, or the night is off", () => {
    expect(dueNow(planned, planned + 3 * HOUR, night)).toBe("drop");
    expect(dueNow(planned, planned, { ...night, status: "cancelled" })).toBe("drop");
    expect(dueNow(planned, planned, { ...night, startsAt: planned - HOUR })).toBe("drop");
    expect(dueNow(planned, planned, null)).toBe("drop");
  });
});

describe("the automatic ones", () => {
  const times = { dayBefore: 18 * 60, morning: 9 * 60, twoHours: false, timeZone: "America/New_York" };
  it("shows when each goes out", () => {
    expect(autoReminderAt(start, times)).toEqual([
      { kind: "reminder_day_before", at: at("2027-01-06T23:00:00Z") },
      { kind: "reminder_morning", at: at("2027-01-07T14:00:00Z") },
    ]);
    // 9:30 AM game: no morning one.
    expect(autoReminderAt(at("2027-01-07T14:30:00Z"), times).map((r) => r.kind)).toEqual(["reminder_day_before"]);
  });
  it("reads which ones are off", () => {
    expect(parseOff("reminder_morning,junk")).toEqual(["reminder_morning"]);
    expect(parseOff(null)).toEqual([]);
  });
});

describe("the finish-your-profile message", () => {
  it("fills the template with the first name only", async () => {
    const env = { WHATSAPP_TOKEN: "tok", WHATSAPP_PHONE_NUMBER_ID: "123" } as Env;
    const sent: unknown[] = [];
    const fetcher = (async (_url: string, init: RequestInit) => {
      const t = JSON.parse(String(init.body)).template;
      sent.push([t.name, t.components[0].parameters.map((p: { text: string }) => p.text)]);
      return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 });
    }) as unknown as typeof fetch;
    const db = { insert: () => ({ values: async () => {} }) } as unknown as DB;
    const audience = { send: [{ playerId: "p1", userId: "u1", name: "Dana K", firstName: "Dana", phone: "+13055550001", to: "13055550001" }], noPhone: [] } as unknown as Audience;
    await sendReminder(env, db, { id: "n1" } as SessionRow, "finish_profile", audience, "https://bhpadel.app", fetcher);
    expect(sent).toEqual([["finish_profile", ["Dana"]]]);
  });
});
