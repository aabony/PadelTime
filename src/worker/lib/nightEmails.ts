import { eq } from "drizzle-orm";
import { gameSessions, user } from "../db/schema";
import type { Env } from "../env";
import { standbyOf } from "../../shared/crowd";
import { money, PAY_METHOD_LABEL } from "../../shared/payments";
import type { MyPayment, PayMethod } from "../../shared/payments";
import { parseNotify, wants, type NotifyTopic } from "../../shared/notify";
import { realEmail } from "../../shared/phone";
import { greetingName, whenText } from "../../shared/whatsapp";
import { loadPlayers } from "./detail";
import type { DB, SessionRow } from "./detail";
import { deliver } from "./email";
import type { EmailContent } from "./email";
import { button, emailPage, factList, heading, paragraph, smallPrint } from "./emailLayout";
import { myPayment } from "./payments";
import { now } from "./util";
import { timeZoneOf } from "./whatsapp";

// The emails a player gets about a night: signed up, on the waitlist, off the
// waitlist, payment confirmed. Each is about something that just happened to
// that one player. They only go to an address its owner confirmed with a code,
// and a failed email is logged, never shown: the change it's about is saved.

export type NightEmailKind = "signed_up" | "approved" | "waitlisted" | "off_waitlist" | "payment_confirmed" | "payment_reminder" | PartnerEmailKind;
/** Team nights: news about who they play with. */
export type PartnerEmailKind = "partner_asked" | "partner_yes" | "partner_no" | "partner_left" | "partner_matched" | "first_sub";

export interface NightEmailFacts {
  /** What to call them. */
  first: string;
  night: string;
  /** "Thu Dec 17 at 7:00 PM", or "game night" with no date set. */
  when: string;
  venue: string | null;
  /** The night's own page in the app, where paying starts too. */
  link: string;
  appUrl: string;
  /** Their place in line, on the waitlist. */
  place?: number;
  /** What they still have to pay. */
  due?: { amountCents: number; memo: string } | null;
  paid?: { amountCents: number; method: PayMethod | null };
  /** Team nights: the partner it's about, "Dana L." */
  partner?: string;
  /** The night has already started. */
  past?: boolean;
}

/** Subject, plain text and HTML of one email about a night. */
export function nightEmail(kind: NightEmailKind, f: NightEmailFacts): EmailContent {
  const day = f.when.split(" at ")[0];
  const due = f.due ?? null;
  const giveUp = "Can't make it? Give up your spot in the app so someone else can play.";
  const pay = due ? `Pay ${money(due.amountCents)}` : "See the night";
  const who = f.partner || "Your partner";
  const oneOnly = "You can say yes to one person. If you don't answer, we match you before the night.";
  const copy = {
    signed_up: {
      subject: `You're in for ${day}`,
      title: `You're in, ${f.first}`,
      intro: due ? "Your spot is saved. Pay to open the session." : "Your spot is saved. See you on court.",
      action: pay,
      note: giveUp,
    },
    approved: {
      subject: `You're approved for ${day}`,
      title: `You're approved, ${f.first}`,
      intro: due ? "You're on the list. Pay the entry fee to confirm your spot." : "The organizer approved your request. See you on court.",
      action: due ? "Confirm your spot" : pay,
      note: giveUp,
    },
    waitlisted: {
      subject: `You're ${f.place ? `#${f.place} in line` : "on the waitlist"} for ${day}`,
      title: f.place ? `You're #${f.place} in line` : "You're on the waitlist",
      intro: "There's no open spot right now, so you're on the waitlist. When one opens for you, you move in automatically and we'll let you know.",
      action: "See the waitlist",
      note: "You don't pay anything unless you get a spot.",
    },
    off_waitlist: {
      subject: `A spot opened: you're in for ${day}`,
      title: "You're off the waitlist",
      intro: `Good news, ${f.first}: a spot opened up and you're in.${due ? " Pay to open the session." : ""}`,
      action: pay,
      note: giveUp,
    },
    payment_confirmed: {
      subject: `We got your ${money(f.paid?.amountCents ?? 0)} for ${day}`,
      title: "We got your payment",
      intro: f.past ? `Thanks, ${f.first}.` : `Thanks, ${f.first}. You're all set for the night.`,
      action: "See the night",
      note: f.past ? "Thanks for playing with us." : "See you on court.",
    },
    payment_reminder: {
      subject: `Your spot for ${day} isn't paid yet`,
      title: "Your spot isn't paid yet",
      intro: `Hi ${f.first}, you're in, and your payment is all that's missing.`,
      action: pay,
      note: "Already sent it? Open the game and tap Confirm Payment so the organizer knows.",
    },
    partner_asked: {
      subject: `${who} wants to play with you on ${day}`,
      title: `${who} wants to play with you`,
      intro: "Partners for the whole night. Say yes or no in the app.",
      action: "Answer",
      note: oneOnly,
    },
    partner_yes: {
      subject: `You and ${who} are a team for ${day}`,
      title: `You and ${who} are a team`,
      intro: "You play every game together. See you on court.",
      action: pay,
      note: giveUp,
    },
    partner_no: {
      subject: `${who} can't team up for ${day}`,
      title: `${who} can't team up this time`,
      intro: "You still have your spot. Ask someone else, bring a friend, or let us match you.",
      action: "Find a partner",
      note: "Still alone before the night? We match you with someone.",
    },
    partner_left: {
      subject: `${who} can't make it on ${day}`,
      title: `${who} can't make it`,
      intro: "You still have your spot, and anything you paid stands. Ask someone else, bring a friend, or let us match you.",
      action: "Find a partner",
      note: "Still alone before the night? We match you with someone.",
    },
    partner_matched: {
      subject: `You play with ${who} on ${day}`,
      title: `You play with ${who}`,
      intro: "We matched you up. You play every game of the night together.",
      action: pay,
      note: giveUp,
    },
    first_sub: {
      subject: `You're first sub for ${day}`,
      title: "You're first sub",
      intro: "An odd number signed up, and you joined last. Come ready to play: you step in if anyone is missing. Bring a friend and you're a team.",
      action: "Bring a friend",
      note: "You pay only if you play.",
    },
  }[kind];

  const facts: [string, string][] = [["Night", f.night]];
  if (f.when !== f.night) facts.push(["When", f.when]);
  if (f.venue) facts.push(["Where", f.venue]);
  if (due) facts.push(["Price", money(due.amountCents)], ["Memo", due.memo]);
  if (f.paid) facts.push(["Paid", money(f.paid.amountCents) + (f.paid.method ? ` with ${PAY_METHOD_LABEL[f.paid.method]}` : "")]);

  const reason = "You got this because you signed up for a BH Padel night.";
  return {
    subject: copy.subject,
    text: [copy.title, copy.intro, facts.map(([k, v]) => `${k}: ${v}`).join("\n"), `${copy.action}: ${f.link}`, copy.note, `${reason}\nChoose what we send you: ${f.appUrl}/app/notifications\nBH Padel, Miami`].join("\n\n"),
    html: emailPage({
      appUrl: f.appUrl,
      title: copy.title,
      preview: copy.intro,
      body: heading(copy.title) + paragraph(copy.intro) + factList(facts) + button(copy.action, f.link) + smallPrint(copy.note),
      reason,
      choose: true,
    }),
  };
}

const PARALLEL = 5;

const dueOf = (p: MyPayment | null) => (p?.status === "unpaid" && p.amountCents > 0 ? { amountCents: p.amountCents, memo: p.note } : null);

/**
 * Email these players about a night, as it stands now, and say who got one. Fire-and-forget (pass it
 * to waitUntil): nothing here throws. Someone who switched these emails off is skipped. A player who has moved on since (left, or
 * got a spot already) is skipped, and so is a sign-up night, which isn't a game.
 */
export async function emailAboutNight(env: Env, db: DB, sessionId: string, kind: NightEmailKind, playerIds: string[], fetcher: typeof fetch = fetch, partners: Map<string, string> = new Map()): Promise<Set<string>> {
  const emailed = new Set<string>();
  if (playerIds.length === 0) return emailed;
  try {
    const [night] = await db.select().from(gameSessions).where(eq(gameSessions.id, sessionId)).limit(1);
    if (!night || night.profileNight) return emailed;
    const roster = await loadPlayers(db, sessionId);
    const targets = roster.filter((p) => playerIds.includes(p.id) && fits(kind, p.status));
    for (let i = 0; i < targets.length; i += PARALLEL) {
      await Promise.all(targets.slice(i, i + PARALLEL).map(async (p) => (await emailPlayer(env, db, night, roster, p, kind, fetcher, partners.get(p.id))) && emailed.add(p.id)));
    }
  } catch (e) {
    console.error(`Night email (${kind}) failed:`, e);
  }
  return emailed;
}

/** The switch on the Notifications page that an email belongs to. */
export const topicOf = (kind: NightEmailKind): NotifyTopic => (kind === "payment_confirmed" || kind === "payment_reminder" ? "payments" : "status");

const fits = (kind: NightEmailKind, status: string): boolean =>
  kind === "payment_confirmed" || (kind.startsWith("partner_") && status === "waitlist") || (kind === "waitlisted" ? status === "waitlist" : status === "confirmed" || status === "checked_in");

async function emailPlayer(
  env: Env,
  db: DB,
  night: SessionRow,
  roster: Awaited<ReturnType<typeof loadPlayers>>,
  player: Awaited<ReturnType<typeof loadPlayers>>[number],
  kind: NightEmailKind,
  fetcher: typeof fetch,
  partner?: string,
): Promise<boolean> {
  if (!player.userId) return false; // a guest has no account to write to
  try {
    const [u] = await db.select({ email: user.email, verified: user.emailVerified, firstName: user.firstName, notify: user.notify }).from(user).where(eq(user.id, player.userId)).limit(1);
    const to = u?.verified ? realEmail(u.email) : "";
    if (!to || !wants(parseNotify(u.notify), topicOf(kind), "email")) return false;
    const timeZone = timeZoneOf(env);
    const appUrl = (env.APP_URL || "https://bhpadel.app").replace(/\/+$/, "");
    const payment = kind === "waitlisted" ? null : await myPayment(db, night, player, timeZone);
    if (kind === "payment_confirmed" && (payment?.status !== "confirmed" || payment.amountCents === 0)) return false;
    if (kind === "payment_reminder" && !dueOf(payment)) return false;
    const content = nightEmail(kind, {
      first: greetingName(u.firstName, player.name),
      night: night.name,
      when: whenText(night.startsAt, timeZone),
      venue: night.venue,
      link: `${appUrl}/join/${night.inviteCode}`,
      appUrl,
      place: kind === "waitlisted" ? standbyOf(roster, player.id).findIndex((r) => r.me) + 1 : undefined,
      due: dueOf(payment),
      paid: kind === "payment_confirmed" && payment ? { amountCents: payment.amountCents, method: payment.method } : undefined,
      partner,
      past: night.startsAt != null && night.startsAt < now(),
    });
    return await deliver(env, to, content, fetcher);
  } catch (e) {
    console.error(`Night email (${kind}) failed:`, e);
    return false;
  }
}
