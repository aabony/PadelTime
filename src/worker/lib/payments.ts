import { and, eq } from "drizzle-orm";
import { payments, payoutDetails, user } from "../db/schema";
import { loadPlayers } from "./detail";
import type { DB, SessionRow } from "./detail";
import type { PlayerRow } from "../../shared/types";
import { NO_PAYOUT, parsePayMethod, paymentCode, paymentNote, paymentView, priceFor } from "../../shared/payments";
import type { MyPayment, PayoutDetails, StoredPaymentStatus } from "../../shared/payments";
import { inviteCode, newId, now } from "./util";

export type PaymentRecord = typeof payments.$inferSelect;

/** Only players with a place owe anything; the waitlist pays once they're in, a team night's sub once they play. */
export const owes = (p: Pick<PlayerRow, "status" | "sub">): boolean => (p.status === "confirmed" || p.status === "checked_in") && !p.sub;

const D1_ROWS_PER_INSERT = 9; // 11 bound parameters a row, 100 a statement

/** Every payment on record for a night, including those of players who left. */
export async function loadPayments(db: DB, sessionId: string): Promise<PaymentRecord[]> {
  return db.select().from(payments).where(eq(payments.sessionId, sessionId));
}

/**
 * Give each of these players their payment (and its code), creating what's
 * missing. Someone who left and joined again gets back the payment they had.
 */
export async function ensurePayments(db: DB, session: SessionRow, roster: PlayerRow[], wanted: PlayerRow[]): Promise<Map<string, PaymentRecord>> {
  const onRoster = new Set(roster.map((p) => p.id));
  for (let attempt = 0; ; attempt++) {
    const rows = await loadPayments(db, session.id);
    const byPlayer = new Map(rows.map((r) => [r.playerId, r]));
    const missing: PlayerRow[] = [];
    for (const p of wanted) {
      const row = byPlayer.get(p.id);
      const orphan = !row && p.userId ? rows.find((r) => r.userId === p.userId && !onRoster.has(r.playerId)) : undefined;
      const found = row ?? orphan;
      if (!found) {
        missing.push(p);
        continue;
      }
      const changes: Partial<PaymentRecord> = {};
      if (found.playerId !== p.id) changes.playerId = p.id;
      if (found.userId !== p.userId) changes.userId = p.userId;
      if (found.name !== p.name) changes.name = p.name;
      // Refunded, then joined again: they owe for the night like anyone else.
      if (found.status === "refunded") Object.assign(changes, { status: "unpaid", paidCents: null, method: null, sentAt: null, confirmedAt: null, confirmedBy: null });
      if (Object.keys(changes).length > 0) {
        await db.update(payments).set({ ...changes, updatedAt: now() }).where(eq(payments.id, found.id));
      }
      byPlayer.set(p.id, { ...found, ...changes });
    }
    if (missing.length === 0) return byPlayer;
    if (attempt === 4) throw new Error("Couldn't create payment codes");
    const ts = now();
    const values = missing.map((p) => ({
      id: newId(),
      sessionId: session.id,
      playerId: p.id,
      userId: p.userId,
      name: p.name,
      code: paymentCode(inviteCode(4)),
      status: "unpaid",
      // The organizer doesn't pay themselves.
      customCents: p.userId === session.createdBy ? 0 : null,
      createdAt: ts,
      updatedAt: ts,
    }));
    // A code already taken, or another request creating the same row, is skipped here and settled by the next pass.
    for (let i = 0; i < values.length; i += D1_ROWS_PER_INSERT) {
      await db.insert(payments).values(values.slice(i, i + D1_ROWS_PER_INSERT)).onConflictDoNothing();
    }
  }
}

/** Who on the roster still owes for the night, for the organizer's lists. Nobody on a free night. */
export async function stillOwes(db: DB, session: SessionRow, players: PlayerRow[]): Promise<Set<string>> {
  if (!session.priceCents) return new Set();
  const byPlayer = new Map((await loadPayments(db, session.id)).map((r) => [r.playerId, r]));
  return new Set(
    players
      .filter((p) => {
        if (!owes(p)) return false;
        const row = byPlayer.get(p.id);
        // Nothing on record yet: they owe the night's price, unless it's the organizer's own night.
        return row ? viewOf(session, row, p).status === "unpaid" : p.userId !== session.createdBy && !!priceFor(session, p.gender);
      })
      .map((p) => p.id),
  );
}

export const storedStatus = (r: PaymentRecord): StoredPaymentStatus =>
  r.status === "sent" || r.status === "confirmed" || r.status === "refunded" ? r.status : "unpaid";

/** Status and amount for a payment, at the night's price for this player. */
export function viewOf(session: SessionRow, r: PaymentRecord, player: PlayerRow | undefined) {
  const price = priceFor(session, player?.gender ?? null) ?? 0;
  return paymentView({ status: storedStatus(r), customCents: r.customCents, paidCents: r.paidCents }, price);
}

export async function payoutOf(db: DB, userId: string): Promise<PayoutDetails> {
  const [row] = await db.select().from(payoutDetails).where(eq(payoutDetails.userId, userId)).limit(1);
  if (!row) return { ...NO_PAYOUT };
  // Before there was a field for each, a phone number could be saved where the email goes.
  const phoneAsEmail = row.zelleEmail?.startsWith("+") ? row.zelleEmail : null;
  return {
    venmo: row.venmo,
    zelleEmail: phoneAsEmail ? null : row.zelleEmail,
    zellePhone: row.zellePhone ?? phoneAsEmail,
    zelleName: row.zelleName,
  };
}

/** The player's own payment, or null when there's nothing for them to pay. */
export async function myPayment(db: DB, session: SessionRow, me: PlayerRow | undefined, timeZone: string): Promise<MyPayment | null> {
  if (session.priceCents == null || !me || !owes(me)) return null;
  const row = (await ensureMine(db, session, me))!;
  const [organizer] = await db.select({ name: user.name, firstName: user.firstName }).from(user).where(eq(user.id, session.createdBy)).limit(1);
  return {
    ...viewOf(session, row, me),
    note: paymentNote(me.name, session.startsAt, timeZone),
    method: parsePayMethod(row.method),
    organizerName: organizer?.firstName || organizer?.name || "the organizer",
    payout: await payoutOf(db, session.createdBy),
  };
}

/** One player's payment. The usual case, polled while the page is open, is a single read. */
export async function ensureMine(db: DB, session: SessionRow, me: PlayerRow): Promise<PaymentRecord | undefined> {
  const [row] = await db
    .select()
    .from(payments)
    .where(and(eq(payments.sessionId, session.id), eq(payments.playerId, me.id)))
    .limit(1);
  if (row && row.status !== "refunded" && row.userId === me.userId) return row;
  return (await ensurePayments(db, session, await loadPlayers(db, session.id), [me])).get(me.id);
}

/** Two roster entries became one: the payment follows, unless both have money on them (then the organizer sees both). */
export async function movePayment(db: DB, sessionId: string, from: string, to: string): Promise<void> {
  const rows = (await loadPayments(db, sessionId)).filter((r) => r.playerId === from || r.playerId === to);
  const moving = rows.find((r) => r.playerId === from);
  const there = rows.find((r) => r.playerId === to);
  if (!moving) return;
  const touched = (r: PaymentRecord) => r.status !== "unpaid" || r.customCents != null;
  if (there && touched(there)) {
    if (!touched(moving)) await db.delete(payments).where(eq(payments.id, moving.id));
    return;
  }
  if (there) await db.delete(payments).where(eq(payments.id, there.id));
  await db.update(payments).set({ playerId: to, updatedAt: now() }).where(eq(payments.id, moving.id));
}

export async function deletePayments(db: DB, sessionId: string): Promise<void> {
  await db.delete(payments).where(eq(payments.sessionId, sessionId));
}
