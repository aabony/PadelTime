// WhatsApp reminders and notifications (Meta WhatsApp Cloud API, direct).
//
// Only one-to-one messages from templates Meta has approved. The templates about
// a night all take the same four values, in this order:
//   {{1}} the player's first name   {{2}} the night's name
//   {{3}} when it is                {{4}} the night's join link
// The wording lives in Meta (WhatsApp Manager > Message templates): the app
// only names the template and fills the values in.

import { onlyWanted, reach, type NotifyPrefs, type NotifyTopic, type NotifyWay, type Ways } from "./notify";

export const WA_TEMPLATES = {
  /** "Hi {{1}}, a reminder that you're signed up for {{2}} on {{3}}. …: {{4}} See you on court!" */
  game_reminder: { label: "Game reminder" },
  /** "Hi {{1}}, good news: a spot opened up and you're now in for {{2}} on {{3}}. Details: {{4}} …" */
  waitlist_spot_open: { label: "Off the waitlist" },
  /** "Hi {{1}}, we got your request to join {{2}} on {{3}}. Tap to confirm you get our messages here: {{4}} We'll let you know when the organizer answers." */
  request_confirm: { label: "Confirm WhatsApp" },
  /** "Hi {{1}}, you're approved for {{2}} on {{3}}. See your spot and how to pay: {{4}} See you on court!" */
  request_approved: { label: "Approved" },
  /** "Hi {{1}}, your spot for {{2}} on {{3}} isn't marked as paid yet. …: {{4}} Thanks!" The link opens the join page, which leads to paying. */
  payment_reminder: { label: "Payment reminder" },
  /** About the account, not the night: {{1}} first name only. The link to /activate is in the text. */
  finish_profile: { label: "Finish your profile" },
} as const;

export type WaKind = keyof typeof WA_TEMPLATES;
export const WA_KINDS = Object.keys(WA_TEMPLATES) as WaKind[];
export const isWaKind = (v: unknown): v is WaKind => typeof v === "string" && v in WA_TEMPLATES;

/**
 * The automatic reminders. Each one sends the game_reminder template, but is
 * logged under its own kind so each goes out once per player.
 */
export const AUTO_REMINDERS = {
  reminder_day_before: { label: "Day-before reminder" },
  reminder_morning: { label: "Morning-of reminder" },
  reminder_two_hours: { label: "2-hour reminder" },
} as const;
export type AutoReminderKind = keyof typeof AUTO_REMINDERS;

/** What a row in the message log can be: a template's name, or one of the automatic reminders. */
export type WaLogKind = WaKind | AutoReminderKind;
/** Every log kind that is a game reminder (the organizer's button and the automatic ones). */
export const REMINDER_KINDS: WaLogKind[] = ["game_reminder", "reminder_day_before", "reminder_morning", "reminder_two_hours"];
export const waKindLabel = (k: string): string =>
  (WA_TEMPLATES as Record<string, { label: string }>)[k]?.label ?? (AUTO_REMINDERS as Record<string, { label: string }>)[k]?.label ?? k;

/** The business number's name: what WhatsApp shows, and the change Meta holds (APPROVED, PENDING_REVIEW, DECLINED, EXPIRED…). */
export interface NumberName {
  name: string | null;
  newName: string | null;
  newStatus: string | null;
}

/** What an admin can do about a name that hasn't switched over yet. */
export function nameStep(n: NumberName, wanted: string): { text: string; apply: boolean } {
  const s = n.newName === wanted ? n.newStatus : null;
  if (s === "PENDING_REVIEW") return { text: `Meta is still reviewing ${wanted}. There's nothing to do until it's approved.`, apply: false };
  if (s === "DECLINED") return { text: `Meta turned down ${wanted}. Appeal it in Meta's Business Support Home.`, apply: false };
  if (s === "EXPIRED") return { text: `Meta's approval of ${wanted} ran out. Ask for the name again in WhatsApp Manager.`, apply: false };
  if (s === "APPROVED" || s === "AVAILABLE_WITHOUT_REVIEW") return { text: `Meta has ${wanted} ready. Enter the number's 6-digit PIN to switch it over.`, apply: true };
  return { text: `Meta lists no change to ${wanted} waiting. If you've just entered the PIN, give it a day or two. Otherwise enter the number's 6-digit PIN once.`, apply: true };
}

/** Template language registered in Meta: "English (US)", or plain "English" if that's how it was created. */
export const WA_LANGUAGE = "en_US";
export const WA_LANGUAGES = ["en_US", "en"] as const;

/** Our status for one message: queued here, then Meta's sent → delivered → read, or failed. */
export type WaStatus = "queued" | "sent" | "delivered" | "read" | "failed";
const RANK: Record<WaStatus, number> = { queued: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

/** Meta's webhooks can arrive out of order: never move a message backwards (a late "sent" after "read"). */
export function nextStatus(current: string, incoming: string): WaStatus | null {
  if (!(incoming in RANK)) return null;
  const cur = (current in RANK ? current : "queued") as WaStatus;
  const inc = incoming as WaStatus;
  if (cur === "failed") return null;
  if (inc === "failed") return cur === "read" ? null : "failed";
  return RANK[inc] > RANK[cur] ? inc : null;
}

/** A stored phone ("+15129923681") as Meta wants it: digits only, with the country code. Null if unusable. */
export function waRecipient(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  // Saved before country codes existed: 10 bare digits are a US number.
  const full = !phone.trim().startsWith("+") && digits.length === 10 ? `1${digits}` : digits;
  return full.length >= 8 && full.length <= 15 ? full : null;
}

/** "Thu Dec 17 at 7:00 PM" in the organizer's time zone. */
export function whenText(startsAt: number | null, timeZone: string): string {
  if (startsAt == null) return "game night";
  const d = new Date(startsAt);
  const opts = (o: Intl.DateTimeFormatOptions) => ({ ...o, timeZone });
  let date: string, time: string;
  try {
    date = d.toLocaleDateString("en-US", opts({ weekday: "short", month: "short", day: "numeric" }));
    time = d.toLocaleTimeString("en-US", opts({ hour: "numeric", minute: "2-digit" }));
  } catch {
    // Unknown time zone: fall back to New York rather than fail the send.
    return whenText(startsAt, "America/New_York");
  }
  return `${date.replace(",", "")} at ${time}`;
}

/** What the template says to call them: the first name from their profile, else the first word of their name. */
export function greetingName(firstName: string | null | undefined, name: string | null | undefined): string {
  const f = firstName?.trim() || name?.trim().split(/\s+/)[0] || "";
  return f || "there";
}

/** Meta rejects template values with newlines, tabs or 5+ spaces in a row. */
export function cleanParam(s: string): string {
  return s.replace(/[\r\n\t]+/g, " ").replace(/ {4,}/g, "   ").trim().slice(0, 200) || "-";
}

/** The JSON body for POST /{phone-number-id}/messages. */
export function templateMessage(to: string, kind: WaKind, values: string[], language: string = WA_LANGUAGE) {
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "template",
    template: {
      name: kind,
      language: { code: language },
      components: [{ type: "body", parameters: values.map((text) => ({ type: "text", text: cleanParam(text) })) }],
    },
  };
}

export interface WaCandidate {
  playerId: string;
  userId: string | null;
  name: string;
  firstName: string | null;
  phone: string | null;
  status: string;
  /** A confirmed email address of theirs, or null. */
  email?: string | null;
  phoneVerified?: boolean;
  /** What they let us send (shared/notify.ts). */
  notify?: NotifyPrefs;
}

/** Someone to message: `to` names them in the log, `ways` is every way it goes out. */
export type WaTarget = WaCandidate & { to: string; ways: Ways };

/**
 * Who a message about a night goes to: everyone in (confirmed or checked in) who
 * can be reached and hasn't switched this topic off, skipping anyone already sent
 * this kind for this night unless `again`. Also says who was left out and why, for the organizer.
 * `can`: the ways this message can go out.
 */
export function reminderTargets(
  players: WaCandidate[],
  alreadySent: Set<string>,
  again = false,
  topic: NotifyTopic = "reminders",
  can: readonly NotifyWay[] = ["whatsapp"],
): { send: WaTarget[]; noPhone: WaCandidate[]; off: WaCandidate[]; alreadySent: WaCandidate[] } {
  const send: WaTarget[] = [];
  const off: WaCandidate[] = [];
  const noPhone: WaCandidate[] = [];
  const skipped: WaCandidate[] = [];
  const seen = new Set<string>();
  for (const p of players) {
    if (p.status !== "confirmed" && p.status !== "checked_in") continue;
    const any = reach({ ...p, to: waRecipient(p.phone) }, can);
    const ways = onlyWanted(any, p.notify ?? {}, topic);
    const to = ways.whatsapp ?? ways.sms ?? ways.email;
    if (!to) {
      (Object.keys(any).length > 0 ? off : noPhone).push(p);
      continue;
    }
    if (!again && alreadySent.has(p.playerId)) {
      skipped.push(p);
      continue;
    }
    if (seen.has(to)) continue; // one number on two roster rows: one message
    seen.add(to);
    send.push({ ...p, to, ways });
  }
  return { send, noPhone, off, alreadySent: skipped };
}

// ---------------------------------------------------------------------------
// Day-before and morning-of reminders, at set local times, and one two hours before the start.

const HOUR = 3600_000;
/** No automatic message after this local hour (10 PM): a late sign-up waits for the morning one. */
const QUIET_FROM_HOUR = 22;
/** Nothing automatic goes out this close to the start: by then players are on their way. */
const CUTOFF = HOUR;
const TWO_HOURS = 2 * HOUR;
/** The morning one is left out when the two-hour one follows it sooner than this. */
const MORNING_GAP = 2 * HOUR;

/** "18:00" → minutes after midnight. "", "0", "off" or anything unreadable → null (that reminder is off). */
export function parseClock(v: string | null | undefined): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(v ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** The calendar date of an instant in a time zone. */
export function localDate(at: number, timeZone: string): { y: number; m: number; d: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "numeric", day: "numeric" }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { y: get("year"), m: get("month"), d: get("day") };
}

/** How far ahead of UTC the zone's clock is at this instant, in ms (New York in winter: -5h). */
function zoneOffset(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
  }).formatToParts(new Date(at));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - Math.floor(at / 1000) * 1000;
}

/** The instant a local date and time happens in a time zone (daylight saving included). */
export function zonedInstant(y: number, m: number, d: number, minutes: number, timeZone: string): number {
  const guess = Date.UTC(y, m - 1, d, 0, minutes);
  const first = guess - zoneOffset(guess, timeZone);
  return guess - zoneOffset(first, timeZone);
}

export interface AutoReminderTimes {
  /** Minutes after midnight, local time; null = that reminder is off. */
  dayBefore: number | null;
  morning: number | null;
  /** The one two hours before the start. */
  twoHours: boolean;
  timeZone: string;
}

/** This night's times, without the reminders its organizer switched off. */
export const withoutOff = (times: AutoReminderTimes, off: AutoReminderKind[]): AutoReminderTimes => ({
  ...times,
  dayBefore: off.includes("reminder_day_before") ? null : times.dayBefore,
  morning: off.includes("reminder_morning") ? null : times.morning,
  twoHours: times.twoHours && !off.includes("reminder_two_hours"),
});

/** Is a morning reminder at this time worth sending, or is it too close to the start or to the two-hour one? */
const morningFits = (at: number, startsAt: number, twoHours: boolean): boolean =>
  twoHours ? at <= startsAt - TWO_HOURS - MORNING_GAP : at < startsAt - CUTOFF;

/**
 * When a night's automatic reminders go out, for the organizer, switched-off ones included.
 * Leaves out one that would come too close to the start, or a morning one the two-hour one makes pointless.
 */
export function autoReminderAt(startsAt: number, times: AutoReminderTimes, off: AutoReminderKind[] = []): { kind: AutoReminderKind; at: number }[] {
  const { y, m, d } = localDate(startsAt, times.timeZone);
  const prev = new Date(Date.UTC(y, m - 1, d - 1));
  const out: { kind: AutoReminderKind; at: number }[] = [];
  if (times.dayBefore != null) out.push({ kind: "reminder_day_before", at: zonedInstant(prev.getUTCFullYear(), prev.getUTCMonth() + 1, prev.getUTCDate(), times.dayBefore, times.timeZone) });
  if (times.morning != null) {
    const at = zonedInstant(y, m, d, times.morning, times.timeZone);
    if (morningFits(at, startsAt, withoutOff(times, off).twoHours)) out.push({ kind: "reminder_morning", at });
  }
  if (times.twoHours) out.push({ kind: "reminder_two_hours", at: startsAt - TWO_HOURS });
  return out.filter((r) => r.at < startsAt - CUTOFF);
}

/**
 * Which automatic reminder a night is due for right now, if any, and when its
 * window opened. A player is sent it once (a message logged since `since`
 * counts), so someone who signs up late still gets the one that's open, and a
 * night moved to another day gets a fresh one.
 *
 * - Day before: from that time until 10 PM the evening before.
 * - Morning of: from that time until the two-hour one takes over (an hour before the start if that one is off).
 * - Two hours before: until an hour before the start.
 */
export function dueAutoReminder(
  s: { startsAt: number | null; status: string; profileNight?: boolean },
  now: number,
  times: AutoReminderTimes,
): { kind: AutoReminderKind; since: number } | null {
  // Nobody plays on a sign-up night, so there is no game to remind anyone about.
  if (s.profileNight || s.startsAt == null) return null;
  if (s.status !== "open" && s.status !== "checkin") return null;
  if (now >= s.startsAt - CUTOFF) return null;
  const twoHoursBefore = s.startsAt - TWO_HOURS;
  if (times.twoHours && now >= twoHoursBefore) return { kind: "reminder_two_hours", since: twoHoursBefore };
  let tz = times.timeZone;
  try {
    localDate(s.startsAt, tz);
  } catch {
    tz = "America/New_York";
  }
  const day = localDate(s.startsAt, tz);
  if (times.morning != null) {
    const from = zonedInstant(day.y, day.m, day.d, times.morning, tz);
    if (now >= from && morningFits(from, s.startsAt, times.twoHours)) return { kind: "reminder_morning", since: from };
  }
  if (times.dayBefore != null) {
    // Date.UTC rolls "day 0" back into the previous month.
    const prev = new Date(Date.UTC(day.y, day.m - 1, day.d - 1));
    const y = prev.getUTCFullYear(), m = prev.getUTCMonth() + 1, d = prev.getUTCDate();
    const from = zonedInstant(y, m, d, times.dayBefore, tz);
    const until = Math.min(Math.max(zonedInstant(y, m, d, QUIET_FROM_HOUR * 60, tz), from + HOUR), s.startsAt - CUTOFF);
    if (now >= from && now < until) return { kind: "reminder_day_before", since: from };
  }
  return null;
}
