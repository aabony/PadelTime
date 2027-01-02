import { and, desc, eq, gte, ne } from "drizzle-orm";
import type { WhatsappCheck } from "../../shared/joinRequests";
import { greetingName, waRecipient, whenText } from "../../shared/whatsapp";
import { user, waMessages } from "../db/schema";
import type { Env } from "../env";
import type { DB, SessionRow } from "./detail";
import { newId, now } from "./util";
import { sendTemplate, timeZoneOf, whatsappConfigured } from "./whatsapp";

// "Tap to confirm you get our messages": a link sent on WhatsApp when someone asks to join.
// Opening it proves the messages arrive, so it's sent until they've done it once for their number.

/** Meta's answers for a template that isn't there, or isn't approved yet. */
export const NO_TEMPLATE = /^(132001|132015|132016):/;

const KIND = "request_confirm";
const DAY = 24 * 3600_000;
export const MAX_A_DAY = 3;
export const GAP_MS = 60_000;

/** Where they stand, from their number now, the number they confirmed, and the one the last link went to. */
export function whatsappState(phone: string | null, okFor: string | null, sentTo: string | undefined): WhatsappCheck | null {
  const to = waRecipient(phone);
  if (!to) return null;
  if (okFor === to) return "confirmed";
  return sentTo ? (sentTo === to ? "sent" : "changed") : null;
}

/** The number each person's latest link about this night went to. */
export async function linksSent(db: DB, sessionId: string): Promise<Map<string, string>> {
  const rows = await db
    .select({ userId: waMessages.userId, phone: waMessages.phone })
    .from(waMessages)
    .where(and(eq(waMessages.sessionId, sessionId), eq(waMessages.kind, KIND), ne(waMessages.status, "failed")))
    .orderBy(waMessages.createdAt);
  return new Map(rows.map((r) => [r.userId as string, r.phone]));
}

export async function myWhatsapp(db: DB, sessionId: string, userId: string): Promise<WhatsappCheck | null> {
  const [[me], [last]] = await Promise.all([
    db.select({ phone: user.phone, okFor: user.whatsappOkFor }).from(user).where(eq(user.id, userId)).limit(1),
    db
      .select({ phone: waMessages.phone })
      .from(waMessages)
      .where(and(eq(waMessages.sessionId, sessionId), eq(waMessages.userId, userId), eq(waMessages.kind, KIND), ne(waMessages.status, "failed")))
      .orderBy(desc(waMessages.createdAt))
      .limit(1),
  ]);
  return me ? whatsappState(me.phone, me.okFor, last?.phone) : null;
}

/** Null when one may go out now, else what to tell them. */
export function tooMany(sentAt: number[], at: number): string | null {
  const today = sentAt.filter((t) => at - t < DAY);
  if (today.some((t) => at - t < GAP_MS)) return "We just sent one. Give it a minute to arrive.";
  return today.length >= MAX_A_DAY ? "That's enough links for today. The organizer still has your request." : null;
}

/** Send the link, unless they've confirmed this number already. Returns what went wrong, or null. */
export async function sendWhatsappCheck(env: Env, db: DB, night: SessionRow, userId: string, appUrl: string, fetcher: typeof fetch = fetch): Promise<string | null> {
  const failed = "We couldn't send it. Check the number in your profile.";
  if (!whatsappConfigured(env)) return failed;
  try {
    const at = now();
    const [[me], sent] = await Promise.all([
      db.select().from(user).where(eq(user.id, userId)).limit(1),
      db.select({ at: waMessages.createdAt }).from(waMessages).where(and(eq(waMessages.userId, userId), eq(waMessages.kind, KIND), gte(waMessages.createdAt, at - DAY))),
    ]);
    const to = waRecipient(me?.phone);
    if (!me || !to) return failed;
    if (me.whatsappOkFor === to) return null;
    const wait = tooMany(sent.map((s) => s.at), at);
    if (wait) return wait;
    // The log row's id is the secret in the link: it says who it was sent to, and at which number.
    const id = newId();
    const link = `${appUrl.replace(/\/$/, "")}/join/${night.inviteCode}?wa=${id}`;
    const result = await sendTemplate(env, to, KIND, [greetingName(me.firstName, me.name), night.name, whenText(night.startsAt, timeZoneOf(env)), link], fetcher);
    // Until Meta approves the message there's nothing to confirm, and nothing for anyone to fix.
    if (!result.ok && NO_TEMPLATE.test(result.error)) return failed;
    await db.insert(waMessages).values({
      id,
      sessionId: night.id,
      userId,
      kind: KIND,
      phone: to,
      status: result.ok ? "sent" : "failed",
      waId: result.ok ? result.waId : null,
      error: result.ok ? null : result.error,
      createdAt: at,
      updatedAt: now(),
    });
    return result.ok ? null : failed;
  } catch (e) {
    console.error("WhatsApp confirm link failed:", e);
    return failed;
  }
}

/** They opened the link. No sign-in needed: only whoever got the message has it. */
export async function confirmWhatsapp(db: DB, sessionId: string, id: string): Promise<boolean> {
  const [m] = await db
    .select({ userId: waMessages.userId, phone: waMessages.phone })
    .from(waMessages)
    .where(and(eq(waMessages.id, id), eq(waMessages.kind, KIND), eq(waMessages.sessionId, sessionId)))
    .limit(1);
  if (!m?.userId) return false;
  await db.update(user).set({ whatsappOkFor: m.phone }).where(eq(user.id, m.userId));
  return true;
}
