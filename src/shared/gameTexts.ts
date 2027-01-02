// "Notify me about new games", by WhatsApp, SMS or email: each is its own switch.
// Only SMS is sent by the app so far; the others say who would like what (on
// Members and the Announce card).
//
// SMS: texts to players who asked for them when a new game opens. These are marketing texts, so US rules apply: only to people
// who switched them on themselves, on a number confirmed with a code, in the
// daytime, and STOP always works (Twilio handles the reply).
//
// The wording below is also what the phone carriers approved (Twilio's A2P 10DLC
// campaign): change it there too when it changes here.
import { splitPhone } from "./phone";

export const TEXTS_LABEL = "Notify me about new games";

/** The ways to hear about new games, in the order they're offered. Each key is an answer on the account. */
export const NOTIFY_WAYS = [
  { key: "gameWhatsapp", label: "WhatsApp" },
  { key: "gameTexts", label: "SMS" },
  { key: "gameEmail", label: "Email" },
] as const;
export type NotifyKey = (typeof NOTIFY_WAYS)[number]["key"];
/** null: never answered, which is not a yes. */
export type NotifyChoice = Record<NotifyKey, boolean | null>;

export const wantsNews = (c: NotifyChoice): boolean => NOTIFY_WAYS.some((w) => c[w.key]);
/** "WhatsApp, SMS", or "" for nobody's choice. */
export const notifyLabel = (c: NotifyChoice & { gameEmailConfirmed: boolean }): string =>
  NOTIFY_WAYS.filter((w) => c[w.key])
    .map((w) => (w.key === "gameEmail" && !c.gameEmailConfirmed ? "Email (not confirmed)" : w.label))
    .join(", ");

export const TEXTS_CONSENT =
  "I agree to get automated marketing texts from BH Padel about new games, usually 1 or 2 a week. Agreeing isn't required to play or buy anything. Message and data rates may apply. Reply STOP to stop, HELP for help.";

/** Florida allows marketing texts from 8 AM to 8 PM, the player's time. */
export const TEXTS_FROM_HOUR = 8;
export const TEXTS_UNTIL_HOUR = 20;

export function mayTextAt(at: number, timeZone: string): boolean {
  const hour = Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(at));
  return hour >= TEXTS_FROM_HOUR && hour < TEXTS_UNTIL_HOUR;
}

/** Plain letters only: one emoji or curly quote more than doubles the price of a text. */
function plain(s: string, max: number): string {
  return s
    .normalize("NFKD")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7e]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

export function newGameText(night: { name: string; when: string; venue: string | null }, link: string): string {
  const what = [plain(night.name, 40) || "Padel night", plain(night.when, 40), plain(night.venue ?? "", 40)].filter(Boolean).join(", ");
  return `BH Padel: new game! ${what}. Save your spot: ${link} Reply STOP to stop.`;
}

/** About a spot or a payment, to someone who switched SMS on for it (notify.ts). */
export function accountText(kind: "approved" | "off_waitlist" | "payment", night: { name: string; when: string }, link: string): string {
  const what = [plain(night.name, 40) || "the game", plain(night.when, 40)].filter(Boolean).join(", ");
  const says = {
    approved: `you're approved for ${what}. Your spot and how to pay:`,
    off_waitlist: `a spot opened and you're in for ${what}. Details:`,
    payment: `your spot for ${what} isn't marked as paid yet. Pay here:`,
  }[kind];
  return `BH Padel: ${says} ${link} Reply STOP to stop.`;
}

/** Everything about an account that decides whether it may be texted. */
export interface TextCandidate extends Pick<NotifyChoice, "gameTexts"> {
  id: string;
  name: string;
  phone: string | null;
  phoneVerified: boolean;
}

/**
 * Who a new game is announced to: everyone who asked for these texts, on a
 * confirmed US number, who isn't already in that game or told about it.
 */
export function textTargets(people: TextCandidate[], skip: Set<string>): (TextCandidate & { phone: string })[] {
  const seen = new Set<string>();
  return people.filter((p): p is TextCandidate & { phone: string } => {
    if (!p.gameTexts || !p.phoneVerified || !p.phone || skip.has(p.id) || seen.has(p.phone)) return false;
    if (!p.phone.startsWith("+") || splitPhone(p.phone).code !== "1") return false;
    seen.add(p.phone);
    return true;
  });
}

/** Twilio's word for where a text is, as ours. Null when it changes nothing. */
export function textStatus(twilio: string): "sent" | "delivered" | "failed" | null {
  if (twilio === "undelivered" || twilio === "failed") return "failed";
  return twilio === "sent" || twilio === "delivered" ? twilio : null;
}

/** What the organizer sees on a night about its announcement. */
export interface AnnounceSummary {
  /** Twilio is ready for these texts. */
  configured: boolean;
  /** Why it can't go out now, or null. */
  blocked: string | null;
  /** The text, as players get it. */
  text: string;
  /** How many get it if it's sent now. */
  count: number;
  /** Accounts that want news by each way (email: confirmed addresses only), and all of them. */
  wants: Record<NotifyKey, number>;
  members: number;
  sent: number;
  delivered: number;
  /** Twilio never answered: they may or may not have got it, so they aren't texted again. */
  unsure: number;
  failed: { name: string; error: string }[];
}

export interface AnnounceResult {
  sent: number;
  failed: number;
  /** Still to be texted: the next batch. */
  left: number;
}
