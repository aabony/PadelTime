import { and, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { payments, payoutDetails } from "../db/schema";
import { loadPlayers, loadSession } from "../lib/detail";
import type { DB, SessionRow } from "../lib/detail";
import { ensureMine, ensurePayments, loadPayments, owes, payoutOf, viewOf } from "../lib/payments";
import { alreadySent, candidatesFor, sendToPlayers, timeZoneOf, whatsappConfigured } from "../lib/whatsapp";
import { hasPayout, normalizeCents, parsePayMethod, paymentNote, validatePayout } from "../../shared/payments";
import type { PaymentRow, PaymentsSummary } from "../../shared/payments";
import { reminderTargets } from "../../shared/whatsapp";
import { now } from "../lib/util";
import type { ApiCtx, AuthedUser } from "./context";
import { canManage } from "./sessions";

export const paymentRoutes = new Hono<ApiCtx>();

// ---------------------------------------------------------------------------
// The organizer's own Venmo, Cash App and Zelle.

paymentRoutes.get("/me/payout", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Organizers only" }, 403);
  return c.json(await payoutOf(c.get("db"), u.id));
});

paymentRoutes.put("/me/payout", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Organizers only" }, 403);
  const result = validatePayout(await c.req.json().catch(() => ({})));
  if (!result.ok) return c.json({ error: result.error }, 400);
  const values = { ...result.payout, updatedAt: now() };
  await c.get("db").insert(payoutDetails).values({ userId: u.id, ...values }).onConflictDoUpdate({ target: payoutDetails.userId, set: values });
  return c.json(result.payout);
});

// ---------------------------------------------------------------------------
// The player: "I've sent it", or not after all.

paymentRoutes.post("/sessions/:id/payment", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (session.priceCents == null) return c.json({ error: "There's nothing to pay for this night" }, 400);
  const me = (await loadPlayers(db, session.id)).find((p) => p.userId === u.id);
  if (!me || !owes(me)) return c.json({ error: "Join the session first" }, 400);
  const body = (await c.req.json().catch(() => ({}))) as { sent?: boolean; method?: string };
  const row = (await ensureMine(db, session, me))!;
  // Each change checks the status it starts from, so it can't undo a confirmation that landed in between.
  if (body.sent === false) {
    await db
      .update(payments)
      .set({ status: "unpaid", paidCents: null, method: null, sentAt: null, updatedAt: now() })
      .where(and(eq(payments.id, row.id), eq(payments.status, "sent")));
  } else {
    await db
      .update(payments)
      .set({ status: "sent", paidCents: viewOf(session, row, me).amountCents, method: parsePayMethod(body.method), sentAt: now(), updatedAt: now() })
      .where(and(eq(payments.id, row.id), eq(payments.status, "unpaid")));
  }
  return c.json({ ok: true });
});

// ---------------------------------------------------------------------------
// The organizer's list.

type Managed = { error: string; status: 401 | 403 | 404 } | { session: SessionRow };

async function managed(db: DB, u: AuthedUser | null, id: string): Promise<Managed> {
  if (!u) return { error: "Sign in required", status: 401 };
  const loaded = await loadSession(db, id);
  if (!loaded) return { error: "Session not found", status: 404 };
  if (!(await canManage(db, loaded.session, u))) return { error: "Organizers only", status: 403 };
  return { session: loaded.session };
}

/** Everyone with a place, then anyone who paid and left. */
async function listFor(db: DB, session: SessionRow): Promise<(PaymentRow & { playerId: string })[]> {
  const roster = await loadPlayers(db, session.id);
  const playing = roster.filter(owes);
  const byPlayer = await ensurePayments(db, session, roster, playing);
  const row = (r: (typeof payments)["$inferSelect"], player: (typeof roster)[number] | undefined, left: boolean) => ({
    id: r.id,
    playerId: r.playerId,
    name: player?.name ?? r.name,
    ...viewOf(session, r, player),
    custom: r.customCents != null,
    method: parsePayMethod(r.method),
    left,
  });
  const inIds = new Set(playing.map((p) => p.id));
  return [
    ...playing.map((p) => row(byPlayer.get(p.id)!, p, false)),
    ...[...byPlayer.values()].filter((r) => !inIds.has(r.playerId) && r.status !== "unpaid").map((r) => row(r, roster.find((p) => p.id === r.playerId), true)),
  ];
}

/** Who hasn't paid, split by whether the app can message them and whether it already has. */
async function unpaidTargets(db: DB, session: SessionRow, list: { playerId: string; status: string; left: boolean }[], again: boolean) {
  const unpaid = new Set(list.filter((p) => p.status === "unpaid" && !p.left).map((p) => p.playerId));
  const players = (await candidatesFor(db, session.id)).filter((p) => unpaid.has(p.playerId));
  return reminderTargets(players, await alreadySent(db, session.id, "payment_reminder"), again);
}

paymentRoutes.get("/sessions/:id/payments", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const m = await managed(db, u, c.req.param("id"));
  if ("error" in m) return c.json({ error: m.error }, m.status);
  const { session } = m;
  if (session.priceCents == null) return c.json({ error: "This night is free" }, 400);
  const list = await listFor(db, session);
  const targets = await unpaidTargets(db, session, list, false);
  const summary: PaymentsSummary = {
    payments: list.map(({ playerId: _, ...p }) => p),
    note: paymentNote(session.startsAt, timeZoneOf(c.env)),
    payoutReady: hasPayout(await payoutOf(db, session.createdBy)),
    payoutMine: session.createdBy === u!.id,
    whatsapp: whatsappConfigured(c.env),
    toRemind: targets.send.length,
    reminded: targets.alreadySent.length,
    noPhone: targets.noPhone.map((p) => p.name),
  };
  return c.json(summary);
});

paymentRoutes.patch("/sessions/:id/payments/:pid", async (c) => {
  const u = c.get("user");
  const db = c.get("db");
  const m = await managed(db, u, c.req.param("id"));
  if ("error" in m) return c.json({ error: m.error }, m.status);
  const { session } = m;
  const row = (await loadPayments(db, session.id)).find((r) => r.id === c.req.param("pid"));
  if (!row) return c.json({ error: "Payment not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { action?: string; cents?: unknown };
  const set = (changes: Partial<typeof payments.$inferInsert>, from: string[]) =>
    db
      .update(payments)
      .set({ ...changes, updatedAt: now() })
      .where(and(eq(payments.id, row.id), inArray(payments.status, from)));

  switch (body.action) {
    // The money arrived (whether or not the player said they'd sent it).
    case "confirm": {
      const player = (await loadPlayers(db, session.id)).find((p) => p.id === row.playerId);
      const { amountCents } = viewOf(session, row, player);
      await set({ status: "confirmed", paidCents: amountCents, confirmedAt: now(), confirmedBy: u!.id }, ["unpaid", "sent"]);
      break;
    }
    // One step back: refunded to confirmed, confirmed to sent (if the player had said so), sent to unpaid.
    case "undo": {
      if (row.status === "refunded") await set({ status: "confirmed" }, ["refunded"]);
      else if (row.status === "confirmed" && row.sentAt != null) await set({ status: "sent", confirmedAt: null, confirmedBy: null }, ["confirmed"]);
      else await set({ status: "unpaid", paidCents: null, method: null, sentAt: null, confirmedAt: null, confirmedBy: null }, ["confirmed", "sent"]);
      break;
    }
    case "refund":
      await set({ status: "refunded" }, ["sent", "confirmed"]);
      break;
    // This player's own price: 0 plays free, null goes back to the night's price.
    case "price": {
      const cents = body.cents === null ? null : normalizeCents(body.cents);
      if (body.cents !== null && cents == null) return c.json({ error: "Enter a price in dollars" }, 400);
      if (row.status !== "unpaid") return c.json({ error: "They've already paid. Undo that first to change the price." }, 400);
      await set({ customCents: cents }, ["unpaid"]);
      break;
    }
    default:
      return c.json({ error: "Unknown action" }, 400);
  }
  return c.json({ ok: true });
});

paymentRoutes.post("/sessions/:id/payments/remind", async (c) => {
  const db = c.get("db");
  const m = await managed(db, c.get("user"), c.req.param("id"));
  if ("error" in m) return c.json({ error: m.error }, m.status);
  const { session } = m;
  if (session.priceCents == null) return c.json({ error: "This night is free" }, 400);
  if (session.status === "cancelled") return c.json({ error: "This night was cancelled" }, 400);
  if (!whatsappConfigured(c.env)) return c.json({ error: "WhatsApp isn't connected yet" }, 400);
  const body = (await c.req.json().catch(() => ({}))) as { again?: boolean };
  const { send } = await unpaidTargets(db, session, await listFor(db, session), body.again === true);
  return c.json(await sendToPlayers(c.env, db, session, "payment_reminder", send, new URL(c.req.url).origin));
});
