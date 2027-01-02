import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { gameSessions, nightReminders } from "../db/schema";
import { loadSession, type SessionRow } from "../lib/detail";
import { audienceFor, problemsFor, sendReminder } from "../lib/reminders";
import { newId, now } from "../lib/util";
import { autoReminderTimes, timeZoneOf, whatsappConfigured } from "../lib/whatsapp";
import { isReminderKind, kindsFor, parseOff, paymentRemindAt, scheduleProblem, type AutoReminder, type ReminderKind, type RemindersSummary, type ReminderStatus } from "../../shared/reminders";
import { AUTO_REMINDERS, autoReminderAt, type AutoReminderKind } from "../../shared/whatsapp";
import type { ApiCtx } from "./context";
import { canManage } from "./sessions";

export const reminderRoutes = new Hono<ApiCtx>();

/** Planned at once for one night; plenty, and it stops a stuck button filling the list. */
const MAX_PLANNED = 10;

/** The night, for its organizer only; otherwise the answer to give. */
async function managed(c: Context<ApiCtx>): Promise<SessionRow | Response> {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const loaded = await loadSession(c.get("db"), c.req.param("id") ?? "");
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  if (!(await canManage(c.get("db"), loaded.session, u))) return c.json({ error: "Organizers only" }, 403);
  return loaded.session;
}

const isOpen = (s: SessionRow) => (s.status === "open" || s.status === "checkin") && (s.startsAt == null || s.startsAt > now());

function autosOf(c: Context<ApiCtx>, s: SessionRow): AutoReminder[] {
  if (s.profileNight || s.startsAt == null) return [];
  const off = parseOff(s.remindersOff);
  return autoReminderAt(s.startsAt, autoReminderTimes(c.env), off).map((r) => ({ ...r, label: AUTO_REMINDERS[r.kind].label, on: !off.includes(r.kind) }));
}

/** The nights this person runs that can still get a reminder, soonest first. */
reminderRoutes.get("/reminders", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isOrganizer) return c.json({ error: "Organizers only" }, 403);
  const db = c.get("db");
  const nights = await db.select().from(gameSessions).where(inArray(gameSessions.status, ["open", "checkin"])).orderBy(asc(gameSessions.startsAt));
  const mine: SessionRow[] = [];
  for (const n of nights) if (isOpen(n) && (await canManage(db, n, u))) mine.push(n);
  // No date yet goes last.
  mine.sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity));
  return c.json({ nights: mine.map((n) => ({ id: n.id, name: n.name, startsAt: n.startsAt })) });
});

reminderRoutes.get("/sessions/:id/reminders", async (c) => {
  const s = await managed(c);
  if (s instanceof Response) return s;
  const db = c.get("db");
  const rows = await db.select().from(nightReminders).where(eq(nightReminders.sessionId, s.id)).orderBy(asc(nightReminders.sendAt));
  const open = isOpen(s);
  const summary: RemindersSummary = {
    configured: whatsappConfigured(c.env),
    open,
    autos: autosOf(c, s),
    payment: s.priceCents && !s.profileNight ? { days: s.paymentRemindDays, at: paymentRemindAt(s, timeZoneOf(c.env)) } : null,
    reminders: rows.map((r) => ({ id: r.id, kind: r.kind as ReminderKind, at: r.sendAt, status: r.status as ReminderStatus, sent: r.sent, failed: r.failed })),
    kinds: open
      ? await Promise.all(
          kindsFor(s).map(async (kind) => {
            const a = await audienceFor(c.env, db, s, kind);
            return { kind, people: a.send.map((p) => p.name), noPhone: a.noPhone, off: a.off };
          }),
        )
      : [],
    problems: await problemsFor(db, s.id),
  };
  return c.json(summary);
});

/** `{ kind, at }` plans one; `{ kind, count }` sends it now to the `count` people the organizer was shown. */
reminderRoutes.post("/sessions/:id/reminders", async (c) => {
  const s = await managed(c);
  if (s instanceof Response) return s;
  const db = c.get("db");
  const body = (await c.req.json().catch(() => ({}))) as { kind?: unknown; at?: unknown; count?: unknown };
  if (!isReminderKind(body.kind) || !kindsFor(s).includes(body.kind)) return c.json({ error: "Pick a reminder" }, 400);
  if (!whatsappConfigured(c.env)) return c.json({ error: "WhatsApp isn't connected yet" }, 400);
  if (!isOpen(s)) return c.json({ error: "Reminders can only go out before the game" }, 400);
  const kind = body.kind;
  const row = { id: newId(), sessionId: s.id, kind, createdBy: c.get("user")!.id, createdAt: now() };

  if (body.at != null) {
    const at = Math.round(Number(body.at));
    const planned = await db.select().from(nightReminders).where(and(eq(nightReminders.sessionId, s.id), eq(nightReminders.status, "planned")));
    if (planned.length >= MAX_PLANNED) return c.json({ error: "That's enough reminders for one night" }, 400);
    const payAt = paymentRemindAt(s, timeZoneOf(c.env));
    const others = [...autosOf(c, s).filter((a) => a.on), ...(payAt == null ? [] : [{ kind: "payment_reminder" as const, at: payAt }]), ...planned.map((p) => ({ kind: p.kind as ReminderKind, at: p.sendAt }))];
    const problem = scheduleProblem(kind, at, now(), s.startsAt, others);
    if (problem) return c.json({ error: problem }, 400);
    await db.insert(nightReminders).values({ ...row, sendAt: at, status: "planned" });
    return c.json({ planned: true });
  }

  const audience = await audienceFor(c.env, db, s, kind);
  // Messages can't be taken back: only send to the number of people the organizer was shown.
  if (body.count !== audience.send.length) return c.json({ error: "The list has changed. Check it and send again." }, 409);
  if (audience.send.length === 0) return c.json({ error: "Nobody needs this one right now" }, 400);
  await db.insert(nightReminders).values({ ...row, sendAt: row.createdAt, status: "sending" });
  const { sent, failed } = await sendReminder(c.env, db, s, kind, audience, new URL(c.req.url).origin);
  await db.update(nightReminders).set({ status: "sent", sent, failed: failed.length }).where(eq(nightReminders.id, row.id));
  return c.json({ sent, failed: failed.length });
});

/** Switch one of the automatic reminders on or off for this night. */
reminderRoutes.put("/sessions/:id/reminders/auto", async (c) => {
  const s = await managed(c);
  if (s instanceof Response) return s;
  const body = (await c.req.json().catch(() => ({}))) as { kind?: unknown; on?: unknown };
  if (typeof body.kind !== "string" || !Object.hasOwn(AUTO_REMINDERS, body.kind) || typeof body.on !== "boolean") return c.json({ error: "Pick a reminder" }, 400);
  const off = new Set(parseOff(s.remindersOff));
  if (body.on) off.delete(body.kind as AutoReminderKind);
  else off.add(body.kind as AutoReminderKind);
  await c.get("db").update(gameSessions).set({ remindersOff: [...off].join(",") || null }).where(eq(gameSessions.id, s.id));
  return c.json({ ok: true });
});

/** Take back one that hasn't gone out. */
reminderRoutes.delete("/sessions/:id/reminders/:reminderId", async (c) => {
  const s = await managed(c);
  if (s instanceof Response) return s;
  const gone = await c
    .get("db")
    .delete(nightReminders)
    .where(and(eq(nightReminders.id, c.req.param("reminderId")), eq(nightReminders.sessionId, s.id), eq(nightReminders.status, "planned")))
    .returning({ id: nightReminders.id });
  return gone.length ? c.json({ ok: true }) : c.json({ error: "It has already gone out" }, 409);
});
