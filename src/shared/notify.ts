// What a player lets the app send them, and how: the Notifications page. News about
// new games is its own set of answers (gameTexts.ts), because those need a yes first.
//
// Only what someone changed is kept (user.notify, "status_email": false). Without an
// answer WhatsApp and email are on. SMS is off: carriers want a yes before the first text.
import { splitPhone } from "./phone";

export const WAY_LABEL = { whatsapp: "WhatsApp", sms: "SMS", email: "Email" } as const;
export type NotifyWay = keyof typeof WAY_LABEL;

export const NOTIFY_TOPICS = [
  { key: "status", label: "Your spot", detail: "You're approved, on the waitlist or off it, and news about your partner.", ways: ["whatsapp", "sms", "email"] },
  { key: "payments", label: "Payments", detail: "A reminder when a game isn't paid yet, and a note when your payment arrives.", ways: ["whatsapp", "sms", "email"] },
  { key: "reminders", label: "Game reminders", detail: "The day before, that morning and 2 hours before you play.", ways: ["whatsapp"] },
] as const satisfies readonly { key: string; label: string; detail: string; ways: readonly NotifyWay[] }[];
export type NotifyTopic = (typeof NOTIFY_TOPICS)[number]["key"];

/** Topic and way → yes or no, for the ones they changed. */
export type NotifyPrefs = Partial<Record<string, boolean>>;
export const prefKey = (topic: NotifyTopic, way: NotifyWay): string => `${topic}_${way}`;

export const isPref = (topic: unknown, way: unknown): boolean =>
  NOTIFY_TOPICS.some((t) => t.key === topic && (t.ways as readonly unknown[]).includes(way));

export function parseNotify(stored: string | null | undefined): NotifyPrefs {
  try {
    const v: unknown = JSON.parse(stored || "{}");
    return v && typeof v === "object" ? (v as NotifyPrefs) : {};
  } catch {
    return {};
  }
}

export const wants = (prefs: NotifyPrefs, topic: NotifyTopic, way: NotifyWay): boolean => prefs[prefKey(topic, way)] ?? way !== "sms";

/** The agreement under the switches. The carriers approved this wording too (Twilio's campaign). */
export const ACCOUNT_TEXTS_CONSENT =
  "I agree to get automated texts from BH Padel about the games I sign up for: my spot and my payments. How many depends on how many games I join. Message and data rates may apply. Reply STOP to stop, HELP for help.";

export type Ways = Partial<Record<NotifyWay, string>>;

/** Each way this person can be reached at all, with the number or address. `sms` needs a confirmed US number. */
export function reach(p: { to: string | null; phone: string | null; phoneVerified?: boolean; email?: string | null }, can: readonly NotifyWay[]): Ways {
  const ways: Ways = {};
  if (can.includes("whatsapp") && p.to) ways.whatsapp = p.to;
  if (can.includes("sms") && p.phoneVerified && p.phone?.startsWith("+") && splitPhone(p.phone).code === "1") ways.sms = p.phone;
  if (can.includes("email") && p.email) ways.email = p.email;
  return ways;
}

export const onlyWanted = (ways: Ways, prefs: NotifyPrefs, topic: NotifyTopic): Ways =>
  Object.fromEntries(Object.entries(ways).filter(([way]) => wants(prefs, topic, way as NotifyWay)));
