import { and, desc, eq, gt } from "drizzle-orm";
import { verification, waMessages } from "../db/schema";
import type { Env } from "../env";
import { waRecipient } from "../../shared/whatsapp";
import type { DB } from "./detail";
import { newId, now } from "./util";
import { sendTemplate } from "./whatsapp";

// Sign-in codes on WhatsApp, from the BH Padel number. Typing one in signs the
// player in and also proves our WhatsApp messages reach them, which Meta's own
// delivery updates can't be relied on for. Unlike a text (Twilio Verify keeps
// that code), we hold this one ourselves, in the `verification` table.

const EXPIRES_MS = 10 * 60_000;
const MAX_ATTEMPTS = 5;
/** Its own key, so it never mixes with the code Better Auth stores under the bare number. */
const identifierOf = (phone: string) => `whatsapp:${phone}`;
/** One row in the message log per number that has confirmed. */
const confirmedId = (to: string) => `whatsapp_code:${to}`;

/** Send `code` to `phone` on WhatsApp. False when it couldn't go out, and then the code is worth nothing. */
export async function sendWhatsAppCode(env: Env, db: DB, phone: string, code: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const to = waRecipient(phone);
  if (!to) return false;
  const identifier = identifierOf(phone);
  const at = new Date(now());
  const id = newId();
  // Stored first: a quick reader could type it before Meta has answered us. A new code replaces the last.
  await db.delete(verification).where(eq(verification.identifier, identifier));
  await db.insert(verification).values({ id, identifier, value: `${code}:0`, expiresAt: new Date(now() + EXPIRES_MS), createdAt: at, updatedAt: at });
  const sent = await sendTemplate(env, to, "whatsapp_code", [code], fetcher);
  if (sent.ok) return true;
  console.error("WhatsApp sign-in code not sent:", sent.error);
  await db.delete(verification).where(eq(verification.id, id));
  return false;
}

/** Is `code` the one we sent to `phone` on WhatsApp? Good once, for 10 minutes and 5 tries. */
export async function checkWhatsAppCode(db: DB, phone: string, code: string): Promise<boolean> {
  const [row] = await db
    .select()
    .from(verification)
    .where(and(eq(verification.identifier, identifierOf(phone)), gt(verification.expiresAt, new Date(now()))))
    .orderBy(desc(verification.createdAt))
    .limit(1);
  if (!row) return false;
  const [stored, tries] = row.value.split(":");
  const attempts = Number(tries) || 0;
  if (attempts >= MAX_ATTEMPTS) return false;
  const unchanged = and(eq(verification.id, row.id), eq(verification.value, row.value));
  if (code !== stored) {
    // Counted only against the value just read, so guesses sent all at once can't share one try.
    await db.update(verification).set({ value: `${stored}:${attempts + 1}` }).where(unchanged);
    return false;
  }
  const used = await db.delete(verification).where(unchanged).returning({ id: verification.id });
  if (used.length === 0) return false;
  await markReached(db, phone);
  return true;
}

/** Remember that WhatsApp reaches this number, for the Members page. Never in the way of signing in. */
async function markReached(db: DB, phone: string): Promise<void> {
  const to = waRecipient(phone);
  if (!to) return;
  const t = now();
  try {
    await db
      .insert(waMessages)
      .values({ id: confirmedId(to), kind: "whatsapp_code", phone: to, status: "read", createdAt: t, updatedAt: t })
      .onConflictDoUpdate({ target: waMessages.id, set: { updatedAt: t } });
  } catch (e) {
    console.error("Couldn't note that WhatsApp works:", e);
  }
}

/** The numbers (digits, as sent to Meta) that have typed in a code from WhatsApp. */
export async function numbersOnWhatsApp(db: DB): Promise<Set<string>> {
  const rows = await db.select({ phone: waMessages.phone }).from(waMessages).where(eq(waMessages.kind, "whatsapp_code"));
  return new Set(rows.map((r) => r.phone));
}
