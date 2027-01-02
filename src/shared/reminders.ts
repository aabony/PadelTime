// The Reminders section of a night: what an organizer can send on WhatsApp, now or at a time they pick,
// next to the automatic day-before, morning-of and two-hour ones.

import { AUTO_REMINDERS, localDate, zonedInstant } from "./whatsapp";
import type { AutoReminderKind } from "./whatsapp";

export const REMINDERS = {
  game_reminder: {
    label: "Game reminder",
    who: "Everyone who's in",
    says: "Hi Dana, a reminder that you're signed up for {night} on {when}. Your spot, courts and the night's details are here: {link}",
  },
  payment_reminder: {
    label: "Payment reminder",
    who: "Everyone who's in and hasn't paid",
    says: "Hi Dana, your spot for {night} on {when} isn't marked as paid yet. You can pay here: {link}",
  },
  finish_profile: {
    label: "Finish your profile",
    who: "Everyone who's in with details missing",
    says: "Hi Dana, your BH Padel player profile is missing some details. Please update your profile here: https://bhpadel.app/activate",
  },
} as const;

export type ReminderKind = keyof typeof REMINDERS;
export const REMINDER_TYPES = Object.keys(REMINDERS) as ReminderKind[];
export const isReminderKind = (v: unknown): v is ReminderKind => typeof v === "string" && Object.hasOwn(REMINDERS, v);

/** planned → sending → sent, or missed when its time passed and it couldn't go. */
export type ReminderStatus = "planned" | "sending" | "sent" | "missed";

export interface NightReminder {
  id: string;
  kind: ReminderKind;
  at: number;
  status: ReminderStatus;
  sent: number;
  failed: number;
}

export interface AutoReminder {
  kind: AutoReminderKind;
  label: string;
  at: number;
  on: boolean;
}

/** What GET /sessions/:id/reminders returns to the organizer. */
export interface RemindersSummary {
  configured: boolean;
  /** Open, and not started: something can still be sent. */
  open: boolean;
  autos: AutoReminder[];
  /** The automatic payment reminder; null on a free night. `at` is null when it's off or there's no date. */
  payment: { days: number; at: number | null } | null;
  reminders: NightReminder[];
  /** What can be sent for this night, and who would get it now. */
  kinds: { kind: ReminderKind; people: string[]; noPhone: string[]; off: string[] }[];
  /** The latest message to each player that couldn't be sent. */
  problems: { name: string; error: string }[];
}

/** Days before the game the automatic payment reminder can go out; 0 = not sent. */
export const PAY_REMIND_DAYS = [0, 1, 2, 3, 4, 5, 7] as const;
export const DEFAULT_PAY_REMIND_DAYS = 2;
export const normalizeRemindDays = (v: unknown): number => ((PAY_REMIND_DAYS as readonly unknown[]).includes(v) ? (v as number) : DEFAULT_PAY_REMIND_DAYS);
export const remindDaysLabel = (days: number): string => (days === 0 ? "Don't send" : `${days} day${days === 1 ? "" : "s"} before`);

/** Earliest and latest it goes out, in minutes after midnight: a 7 AM game doesn't wake anyone up two days before. */
const PAY_FROM = 9 * 60;
const PAY_UNTIL = 20 * 60;

/** When the automatic payment reminder goes out: that many days before, at the time the game starts. Null: it doesn't. */
export function paymentRemindAt(night: { startsAt: number | null; priceCents: number | null; profileNight: boolean; paymentRemindDays: number }, timeZone: string): number | null {
  if (night.startsAt == null || !night.priceCents || night.profileNight || night.paymentRemindDays <= 0) return null;
  const { y, m, d } = localDate(night.startsAt, timeZone);
  const minutes = Math.floor((night.startsAt - zonedInstant(y, m, d, 0, timeZone)) / 60_000);
  const day = new Date(Date.UTC(y, m - 1, d - night.paymentRemindDays));
  return zonedInstant(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.min(Math.max(minutes, PAY_FROM), PAY_UNTIL), timeZone);
}

/** Someone reminded to pay this recently is left out of the automatic one. */
export const PAY_GAP_MS = 24 * 3600_000;

/** Two game reminders closer together than this are one too many. */
export const REMINDER_GAP_MS = 3600_000;
/** The check runs every 15 minutes. A reminder it couldn't send this long after its time is dropped, not sent late. */
export const REMINDER_LATE_MS = 2 * 3600_000;
/** Nobody is asked to finish their profile more than once in this long, whichever night it's for. */
export const PROFILE_GAP_MS = 7 * 24 * 3600_000;

export const parseOff = (v: string | null | undefined): AutoReminderKind[] =>
  (v ?? "").split(",").filter((k): k is AutoReminderKind => Object.hasOwn(AUTO_REMINDERS, k));

/** Which reminders make sense for a night: no game on a sign-up night, nothing to pay on a free one. */
export function kindsFor(night: { priceCents: number | null; profileNight: boolean }): ReminderKind[] {
  if (night.profileNight) return ["finish_profile"];
  return REMINDER_TYPES.filter((k) => k !== "payment_reminder" || !!night.priceCents);
}

/** Why a reminder can't be scheduled for this time, or null when it can. */
export function scheduleProblem(
  kind: ReminderKind,
  at: number,
  now: number,
  startsAt: number | null,
  others: { kind: ReminderKind | AutoReminderKind; at: number }[],
): string | null {
  if (!Number.isFinite(at)) return "Pick a date and time";
  if (startsAt == null) return "Set the night's date and time first";
  if (at <= now) return "Pick a time that hasn't passed";
  if (at >= startsAt) return "Pick a time before the game starts";
  const same = others.some((o) => (o.kind === kind || (kind === "game_reminder" && Object.hasOwn(AUTO_REMINDERS, o.kind))) && Math.abs(o.at - at) < REMINDER_GAP_MS);
  return same ? "There's already one within an hour of that time" : null;
}

/** What the check does with a planned reminder: send it, drop it, or leave it for later. */
export function dueNow(at: number, now: number, night: { status: string; startsAt: number | null } | null): "send" | "drop" | "wait" {
  if (at > now) return "wait";
  if (!night || (night.status !== "open" && night.status !== "checkin")) return "drop";
  if (night.startsAt == null || night.startsAt <= now || now - at > REMINDER_LATE_MS) return "drop";
  return "send";
}
