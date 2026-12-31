// WhatsApp reminders and notifications (Meta WhatsApp Cloud API, direct).
//
// Only one-to-one messages from templates Meta has approved. The templates about
// a night all take the same four values, in this order:
//   {{1}} the player's first name   {{2}} the night's name
//   {{3}} when it is                {{4}} the night's join link
// finish_profile is about the account instead: {{1}} first name, {{2}} what is missing.
// The wording lives in Meta (WhatsApp Manager > Message templates): the app
// only names the template and fills the values in.

import { isProfileComplete, listWords, namesFromLegacy, stillMissing } from "./profile";
import type { StoredProfile } from "./profile";

export const WA_TEMPLATES = {
  /** WELCOME below: sent once, the moment someone finishes signing up. */
  whatsapp_welcome: { label: "Welcome" },
  /** "Hi {{1}}, a reminder that you're signed up for {{2}} on {{3}}. …: {{4}} See you on court!" */
  game_reminder: { label: "Game reminder" },
  /** "Hi {{1}}, good news: a spot opened up and you're now in for {{2}} on {{3}}. Details: {{4}} …" */
  waitlist_spot_open: { label: "Off the waitlist" },
  /** "Hi {{1}}, your spot for {{2}} on {{3}} isn't marked as paid yet. …: {{4}} Thanks!" The link opens the join page, which leads to paying. */
  payment_reminder: { label: "Payment reminder" },
  /** PROFILE_REMINDER below, with an "Update my profile" button to /activate that is part of the template. */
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
} as const;
export type AutoReminderKind = keyof typeof AUTO_REMINDERS;

/** What a row in the message log can be: a template's name, or one of the automatic reminders. */
export type WaLogKind = WaKind | AutoReminderKind;
/** Every log kind that is a game reminder (the organizer's button and the automatic ones). */
export const REMINDER_KINDS: WaLogKind[] = ["game_reminder", "reminder_day_before", "reminder_morning"];
export const waKindLabel = (k: string): string =>
  (WA_TEMPLATES as Record<string, { label: string }>)[k]?.label ?? (AUTO_REMINDERS as Record<string, { label: string }>)[k]?.label ?? k;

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
}

/**
 * Who a game reminder goes to: everyone in (confirmed or checked in) with a
 * usable phone, skipping anyone already sent this kind for this night unless
 * `again`. Also says who was left out and why, for the organizer.
 */
export function reminderTargets(
  players: WaCandidate[],
  alreadySent: Set<string>,
  again = false,
): { send: (WaCandidate & { to: string })[]; noPhone: WaCandidate[]; alreadySent: WaCandidate[] } {
  const send: (WaCandidate & { to: string })[] = [];
  const noPhone: WaCandidate[] = [];
  const skipped: WaCandidate[] = [];
  const seen = new Set<string>();
  for (const p of players) {
    if (p.status !== "confirmed" && p.status !== "checked_in") continue;
    const to = waRecipient(p.phone);
    if (!to) {
      noPhone.push(p);
      continue;
    }
    if (!again && alreadySent.has(p.playerId)) {
      skipped.push(p);
      continue;
    }
    if (seen.has(to)) continue; // one number on two roster rows: one message
    seen.add(to);
    send.push({ ...p, to });
  }
  return { send, noPhone, alreadySent: skipped };
}

/** The finish_profile template as submitted to Meta. Only shown here: a change has to be made, and approved, there. */
export const PROFILE_REMINDER = "Hi {{1}}, your BH Padel player profile is missing some details: {{2}}. We use them to put you on the right court on game night. You can add them with the button below.";
export const PROFILE_REMINDER_BUTTON = "Update my profile";

export const profileReminderText = (first: string, missing: string): string => PROFILE_REMINDER.replace("{{1}}", first).replace("{{2}}", missing);

export interface ProfileReminderTarget {
  userId: string;
  name: string;
  first: string;
  missing: string;
  to: string;
}

/**
 * Who gets the profile reminder: an unfinished profile and a usable phone. `sentTo` holds the account ids
 * and numbers already messaged; a number on two accounts gets one message.
 */
export function profileReminderTargets(
  accounts: (StoredProfile & { id: string; name: string; email: string })[],
  sentTo: Set<string>,
): ProfileReminderTarget[] {
  const out: ProfileReminderTarget[] = [];
  const seen = new Set(sentTo);
  for (const a of accounts) {
    const to = waRecipient(a.phone);
    if (!to || seen.has(a.id) || seen.has(to) || isProfileComplete(a)) continue;
    seen.add(to);
    const missing = stillMissing(a);
    // Only a name to confirm, from before the profile form: the form still asks, but there's nothing to list.
    out.push({ userId: a.id, name: a.name, first: greetingName(a.firstName, namesFromLegacy(a.name, a.email).firstName), missing: listWords(missing) || "first and last name", to });
  }
  return out;
}

/** How long before the same person can be asked again, from their own card. */
export const ASK_AGAIN_MS = 7 * 24 * 3600_000;
export const mayAskAgain = (lastAt: number, now: number): boolean => now - lastAt >= ASK_AGAIN_MS;

/** What GET /admin/whatsapp/profile returns. */
export interface ProfileReminders {
  configured: boolean;
  /** Who would get one now, with what their message says is missing. */
  targets: { name: string; first: string; missing: string }[];
  /** Newest first. */
  messages: { userId: string | null; name: string; status: WaStatus; error: string | null; at: number }[];
}

/** The whatsapp_welcome template as submitted to Meta: {{1}} first name, {{2}} their own link. */
export const WELCOME = "Hi {{1}}, you're signed up for BH Padel game updates on WhatsApp. Tap to confirm you got this: {{2}} See you on court!";

/** Path of the link in the welcome. Opening it is the proof that WhatsApp reaches them. */
export const welcomePath = (code: string): string => `/wa/${code}`;

/** Does WhatsApp reach a member: they opened the link (or Meta saw them read it), not yet, or the send failed. */
export type WhatsAppReach = "confirmed" | "waiting" | "failed";
export function whatsAppReach(status: string | null | undefined): WhatsAppReach | null {
  if (!status) return null;
  return status === "read" ? "confirmed" : status === "failed" ? "failed" : "waiting";
}

/** Automatic reminders: a night is due once it starts within `hours` and hasn't started yet. */
export function dueForAutoReminder(
  s: { startsAt: number | null; status: string; profileNight?: boolean },
  now: number,
  hours: number,
): boolean {
  // Nobody plays on a sign-up night, so there is no game to remind anyone about.
  if (s.profileNight) return false;
  if (!(hours > 0) || s.startsAt == null) return false;
  if (s.status !== "open" && s.status !== "checkin") return false;
  return s.startsAt > now && s.startsAt - now <= hours * 3600_000;
}

// ---------------------------------------------------------------------------
// Day-before and morning-of reminders, at set local times.

const HOUR = 3600_000;
/** No automatic message after this local hour (10 PM): a late sign-up waits for the morning one. */
const QUIET_FROM_HOUR = 22;
/** The morning one stops this long before the start: by then players are on their way. */
const MORNING_CUTOFF = HOUR;

/** "18:00" → minutes after midnight. "", "0", "off" or anything unreadable → null (that reminder is off). */
export function parseClock(v: string | null | undefined): number | null {
  const m = /^\s*(\d{1,2}):(\d{2})\s*$/.exec(v ?? "");
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
}

/** "6 PM", "9:30 AM" for the organizer's card. */
export function clockText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

/** The calendar date of an instant in a time zone. */
function localDate(at: number, timeZone: string): { y: number; m: number; d: number } {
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
  timeZone: string;
}

/**
 * Which automatic reminder a night is due for right now, if any, and when its
 * window opened. A player is sent it once (a message logged since `since`
 * counts), so someone who signs up late still gets the one that's open, and a
 * night moved to another day gets a fresh one.
 *
 * - Day before: from that time until 10 PM the evening before.
 * - Morning of: from that time until an hour before the start.
 */
export function dueAutoReminder(
  s: { startsAt: number | null; status: string; profileNight?: boolean },
  now: number,
  times: AutoReminderTimes,
): { kind: AutoReminderKind; since: number } | null {
  // Nobody plays on a sign-up night, so there is no game to remind anyone about.
  if (s.profileNight || s.startsAt == null) return null;
  if (s.status !== "open" && s.status !== "checkin") return null;
  if (now >= s.startsAt) return null;
  let tz = times.timeZone;
  try {
    localDate(s.startsAt, tz);
  } catch {
    tz = "America/New_York";
  }
  const day = localDate(s.startsAt, tz);
  if (times.morning != null) {
    const from = zonedInstant(day.y, day.m, day.d, times.morning, tz);
    if (now >= from && now < s.startsAt - MORNING_CUTOFF) return { kind: "reminder_morning", since: from };
  }
  if (times.dayBefore != null) {
    // Date.UTC rolls "day 0" back into the previous month.
    const prev = new Date(Date.UTC(day.y, day.m - 1, day.d - 1));
    const y = prev.getUTCFullYear(), m = prev.getUTCMonth() + 1, d = prev.getUTCDate();
    const from = zonedInstant(y, m, d, times.dayBefore, tz);
    const until = Math.min(Math.max(zonedInstant(y, m, d, QUIET_FROM_HOUR * 60, tz), from + HOUR), s.startsAt - MORNING_CUTOFF);
    if (now >= from && now < until) return { kind: "reminder_day_before", since: from };
  }
  return null;
}

/** "at 6 PM the day before and at 9 AM on the day", for the organizer's card. Null when both are off. */
export function autoReminderText(times: AutoReminderTimes, hoursBefore = 0): string | null {
  const parts: string[] = [];
  if (times.dayBefore != null) parts.push(`at ${clockText(times.dayBefore)} the day before`);
  if (times.morning != null) parts.push(`at ${clockText(times.morning)} on the day`);
  if (hoursBefore > 0) parts.push(`${hoursBefore} hour${hoursBefore === 1 ? "" : "s"} before the start`);
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** What GET /sessions/:id/whatsapp returns to the organizer. */
export interface WhatsAppSummary {
  configured: boolean;
  /** When players get a reminder without anyone pressing a button, e.g. "at 6 PM the day before and at 9 AM on the day". */
  autoText: string | null;
  /** Players in with a usable phone who haven't had a game reminder yet. */
  toRemind: number;
  /** Players in with no usable phone on their profile. */
  noPhone: string[];
  messages: {
    playerId: string | null;
    name: string;
    kind: WaLogKind;
    status: WaStatus;
    error: string | null;
    at: number;
  }[];
}
