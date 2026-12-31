import { desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { user, waMessages } from "../db/schema";
import { loadSession, type DB } from "../lib/detail";
import {
  alreadySent,
  applyStatuses,
  autoReminderTimes,
  autoRemindHours,
  candidatesFor,
  confirmWelcome,
  registerNumber,
  sendProfileReminders,
  sendTemplate,
  sendToPlayers,
  sendWelcome,
  statusUpdates,
  validSignature,
  whatsappConfigured,
} from "../lib/whatsapp";
import { parseGender } from "../../shared/genders";
import {
  autoReminderText,
  greetingName,
  mayAskAgain,
  profileReminderTargets,
  REMINDER_KINDS,
  reminderTargets,
  waRecipient,
  type ProfileReminders,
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

// ---------------------------------------------------------------------------
// Admins: ask everyone with an unfinished profile to finish it, once each.

/** Meta takes a night's worth easily; this keeps one tap within what a Worker may do per request. */
const PROFILE_BATCH = 40;

async function profileReminders(db: DB) {
  const accounts = (await db.select().from(user).orderBy(user.name)).map((a) => ({ ...a, gender: parseGender(a.gender) }));
  const log = await db.select().from(waMessages).where(eq(waMessages.kind, "finish_profile")).orderBy(desc(waMessages.updatedAt));
  const sentTo = new Set(log.filter((m) => m.status !== "failed").flatMap((m) => [m.userId ?? "", m.phone]));
  return { accounts, log, targets: profileReminderTargets(accounts, sentTo) };
}

whatsappRoutes.get("/admin/whatsapp/profile", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const { accounts, log, targets } = await profileReminders(c.get("db"));
  const names = new Map(accounts.map((a) => [a.id, a.name]));
  const res: ProfileReminders = {
    configured: whatsappConfigured(c.env),
    targets: targets.map(({ name, first, missing }) => ({ name, first, missing })),
    messages: log.map((m) => ({ userId: m.userId, at: m.createdAt, name: names.get(m.userId ?? "") ?? `+${m.phone}`, status: m.status as WaStatus, error: m.error })),
  };
  return c.json(res);
});

whatsappRoutes.post("/admin/whatsapp/profile", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  if (!whatsappConfigured(c.env)) return c.json({ error: "WhatsApp isn't connected yet" }, 400);
  const body = (await c.req.json().catch(() => ({}))) as { test?: unknown; count?: unknown; userId?: unknown };
  if (body.test === true) {
    // To the admin's own phone, and not in the log: it isn't their reminder.
    const to = waRecipient(u.phone);
    if (!to) return c.json({ error: "Add your phone number to your profile first" }, 400);
    const r = await sendTemplate(c.env, to, "finish_profile", [greetingName(u.firstName, u.name), "date of birth, gender and level"]);
    return r.ok ? c.json({ sent: 1, failed: [] }) : c.json({ error: r.error }, 400);
  }
  const { accounts, log, targets } = await profileReminders(c.get("db"));
  if (typeof body.userId === "string") {
    // One person, from their card. Someone asked a while ago may be asked again, on purpose.
    const [one] = profileReminderTargets(accounts.filter((a) => a.id === body.userId), new Set());
    if (!one) return c.json({ error: "Their profile is finished, or there's no phone number to message" }, 400);
    const last = log.find((m) => m.status !== "failed" && (m.userId === one.userId || m.phone === one.to));
    if (last && !mayAskAgain(last.createdAt, Date.now())) return c.json({ error: "They've already been asked this week" }, 409);
    const r = await sendProfileReminders(c.env, c.get("db"), [one], { again: true });
    return r.failed[0] ? c.json({ error: r.failed[0].error }, 400) : c.json(r);
  }
  // Messages can't be taken back: only send to the number of people the admin was shown.
  if (body.count !== targets.length) return c.json({ error: "The list has changed. Check it and send again." }, 409);
  return c.json(await sendProfileReminders(c.env, c.get("db"), targets.slice(0, PROFILE_BATCH)));
});

// ---------------------------------------------------------------------------
// The welcome (sent from PUT/PATCH /me/profile when someone finishes signing up).

// Opened from the link in the welcome, on whatever browser WhatsApp uses: no sign-in. A POST, because
// WhatsApp itself fetches links to preview them and that must not count.
whatsappRoutes.post("/whatsapp/welcome/:code", async (c) => {
  const r = await confirmWelcome(c.get("db"), c.req.param("code"));
  return r ? c.json(r) : c.json({ error: "This link doesn't work. Check that you opened all of it." }, 404);
});

// Admins: send one member the welcome, for people who signed up before it existed or never confirmed.
whatsappRoutes.post("/admin/members/:id/welcome", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const db = c.get("db");
  const [person] = await db.select().from(user).where(eq(user.id, c.req.param("id"))).limit(1);
  if (!person) return c.json({ error: "That member no longer exists" }, 404);
  const r = await sendWelcome(c.env, db, person, new URL(c.req.url).origin, { again: true });
  return r.ok ? c.json({ ok: true }) : c.json({ error: r.error }, 400);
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
