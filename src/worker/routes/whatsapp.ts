import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { waMessages } from "../db/schema";
import { loadSession } from "../lib/detail";
import {
  alreadySent,
  applyStatuses,
  autoReminderTimes,
  autoRemindHours,
  candidatesFor,
  registerNumber,
  sendToPlayers,
  statusUpdates,
  validSignature,
  whatsappConfigured,
} from "../lib/whatsapp";
import {
  autoReminderText,
  REMINDER_KINDS,
  reminderTargets,
  type WaLogKind,
  type WaStatus,
  type WhatsAppSummary,
} from "../../shared/whatsapp";
import type { ApiCtx } from "./context";
import { canManage } from "./sessions";

export const whatsappRoutes = new Hono<ApiCtx>();

// ---------------------------------------------------------------------------
// Meta's webhook: https://<app>/api/whatsapp/webhook, "messages" field.

// "Verify and save" in Meta's dashboard: echo the challenge when the verify token matches.
whatsappRoutes.get("/whatsapp/webhook", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge") ?? "";
  const expected = c.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === "subscribe" && expected && token === expected) return c.text(challenge, 200);
  return c.text("Forbidden", 403);
});

// Delivery receipts (sent / delivered / read / failed). Signed with the app secret.
whatsappRoutes.post("/whatsapp/webhook", async (c) => {
  const raw = await c.req.text();
  const secret = c.env.WHATSAPP_APP_SECRET;
  if (!secret || !(await validSignature(secret, raw, c.req.header("x-hub-signature-256")))) {
    return c.text("Bad signature", 401);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return c.text("ok", 200);
  }
  try {
    await applyStatuses(c.get("db"), statusUpdates(payload));
  } catch (e) {
    // Answer 200 anyway: Meta retries failures for days, and a receipt isn't worth that.
    console.error("WhatsApp webhook failed:", e);
  }
  return c.text("ok", 200);
});

// ---------------------------------------------------------------------------
// Organizer: what's been sent for a night, and "Send reminder".

whatsappRoutes.get("/sessions/:id/whatsapp", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  if (!(await canManage(db, loaded.session, u))) return c.json({ error: "Organizers only" }, 403);
  const sessionId = loaded.session.id;

  const players = await candidatesFor(db, sessionId);
  const targets = reminderTargets(players, await alreadySent(db, sessionId, REMINDER_KINDS));
  const names = new Map(players.map((p) => [p.playerId, p.name]));
  const rows = await db
    .select()
    .from(waMessages)
    .where(eq(waMessages.sessionId, sessionId))
    .orderBy(desc(waMessages.createdAt))
    .limit(300);
  const summary: WhatsAppSummary = {
    configured: whatsappConfigured(c.env),
    autoText: loaded.session.profileNight ? null : autoReminderText(autoReminderTimes(c.env), autoRemindHours(c.env)),
    toRemind: targets.send.length,
    noPhone: targets.noPhone.map((p) => p.name),
    messages: rows.map((r) => ({
      playerId: r.playerId,
      name: (r.playerId && names.get(r.playerId)) || `+${r.phone}`,
      kind: r.kind as WaLogKind,
      status: r.status as WaStatus,
      error: r.error,
      at: r.createdAt,
    })),
  };
  return c.json(summary);
});

whatsappRoutes.post("/sessions/:id/whatsapp/remind", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!(await canManage(db, session, u))) return c.json({ error: "Organizers only" }, 403);
  if (!whatsappConfigured(c.env)) return c.json({ error: "WhatsApp isn't connected yet" }, 400);
  if (["complete", "cancelled"].includes(session.status)) return c.json({ error: "This night is over" }, 400);
  const body = (await c.req.json().catch(() => ({}))) as { again?: boolean };

  const players = await candidatesFor(db, session.id);
  const { send, noPhone, alreadySent: skipped } = reminderTargets(players, await alreadySent(db, session.id, REMINDER_KINDS), body.again === true);
  const result = await sendToPlayers(c.env, db, session, "game_reminder", send, new URL(c.req.url).origin);
  return c.json({ ...result, noPhone: noPhone.map((p) => p.name), alreadySent: skipped.length });
});

// Admins: switch the business number on for sending (fixes 133010 "Account not registered").
whatsappRoutes.post("/whatsapp/register", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { pin?: unknown };
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const r = await registerNumber(c.env, pin);
  if (!r.ok) return c.json({ error: `Meta said ${r.error}` }, 400);
  return c.json({ ok: true });
});
