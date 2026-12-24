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

/** What GET /admin/whatsapp/profile returns. */
export interface ProfileReminders {
  configured: boolean;
  /** Who would get one now, with what their message says is missing. */
  targets: { name: string; first: string; missing: string }[];
  messages: { name: string; status: WaStatus; error: string | null }[];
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

/** What GET /sessions/:id/whatsapp returns to the organizer. */
export interface WhatsAppSummary {
  configured: boolean;
  autoRemindHours: number;
  /** Players in with a usable phone who haven't had a game reminder yet. */
  toRemind: number;
  /** Players in with no usable phone on their profile. */
  noPhone: string[];
  messages: {
    playerId: string | null;
    name: string;
    kind: WaKind;
    status: WaStatus;
    error: string | null;
    at: number;
  }[];
}
