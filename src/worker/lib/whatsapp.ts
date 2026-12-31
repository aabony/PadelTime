import { and, eq, gte, inArray, lte, ne, or } from "drizzle-orm";
import { gameSessions, sessionPlayers, user, waMessages } from "../db/schema";
import type { Env } from "../env";
import type { DB } from "./detail";
import { newId, now } from "./util";
import {
  ASK_AGAIN_MS,
  dueAutoReminder,
  dueForAutoReminder,
  parseClock,
  greetingName,
  nextStatus,
  reminderTargets,
  templateMessage,
  waRecipient,
  WA_LANGUAGES,
  welcomePath,
  whenText,
  type AutoReminderTimes,
  type WaCandidate,
  type ProfileReminderTarget,
  type WaKind,
  type WaLogKind,
} from "../../shared/whatsapp";

// Sends WhatsApp template messages through Meta's Cloud API and keeps a log in
// wa_messages that Meta's status webhooks update. Nothing here throws on a
// failed send: the failure is logged on the message and shown to the organizer.

export const GRAPH_VERSION = "v23.0";
const ATTEMPT_TIMEOUT_MS = 8000;
const MAX_ATTEMPTS = 2;
/** Meta's Cloud API takes far more, but a night's reminders go out a few at a time to stay polite. */
const PARALLEL = 5;

export const whatsappConfigured = (env: Env): boolean => !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_NUMBER_ID);
export const timeZoneOf = (env: Env): string => env.TIME_ZONE || "America/New_York";
export const autoRemindHours = (env: Env): number => {
  const h = Number(env.WHATSAPP_AUTO_REMIND_HOURS);
  return Number.isFinite(h) && h > 0 ? Math.min(h, 72) : 0;
};

/** The day-before and morning-of send times (WHATSAPP_REMIND_DAY_BEFORE / WHATSAPP_REMIND_MORNING, "HH:MM" local; unset or "off" = not sent). */
export const autoReminderTimes = (env: Env): AutoReminderTimes => ({
  dayBefore: parseClock(env.WHATSAPP_REMIND_DAY_BEFORE),
  morning: parseClock(env.WHATSAPP_REMIND_MORNING),
  timeZone: timeZoneOf(env),
});

export type SendResult = { ok: true; waId: string } | { ok: false; error: string };

/** One template message. Retries once on a rate limit or a Meta hiccup; a bad number or template fails straight away. */
/** The template language that last worked for each template (per isolate), so the fallback is tried once. */
const workingLanguage = new Map<WaKind, string>();

export async function sendTemplate(
  env: Env,
  to: string,
  kind: WaKind,
  values: string[],
  fetcher: typeof fetch = fetch,
): Promise<SendResult> {
  if (!whatsappConfigured(env)) return { ok: false, error: "WhatsApp isn't connected yet" };
  const known = workingLanguage.get(kind);
  const languages = known ? [known, ...WA_LANGUAGES.filter((l) => l !== known)] : [...WA_LANGUAGES];
  let result: SendResult & { code?: number } = { ok: false, error: "not sent" };
  for (const language of languages) {
    result = await sendOnce(env, to, kind, values, language, fetcher);
    if (result.ok) {
      workingLanguage.set(kind, language);
      return result;
    }
    // 132001: no template by that name in that language: try the template's other English code.
    if (result.code !== 132001) break;
  }
  return { ok: false, error: result.ok ? "" : result.error };
}

async function sendOnce(
  env: Env,
  to: string,
  kind: WaKind,
  values: string[],
  language: string,
  fetcher: typeof fetch,
): Promise<SendResult & { code?: number }> {
  const url = `https://graph.facebook.com/${GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/messages`;
  const body = JSON.stringify(templateMessage(to, kind, values, language));
  let problem = "";
  let code: number | undefined;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const res = await fetcher(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
        body,
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      const data = (await res.json().catch(() => ({}))) as {
        messages?: { id?: string }[];
        error?: { message?: string; code?: number; error_data?: { details?: string } };
      };
      const waId = data.messages?.[0]?.id;
      if (res.ok && waId) return { ok: true, waId };
      const e = data.error;
      code = e?.code;
      problem = e ? `${e.code ?? res.status}: ${e.error_data?.details || e.message || "error"}` : `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
    } catch (e) {
      problem = String((e as Error)?.message ?? e);
    }
    if (attempt < MAX_ATTEMPTS) await new Promise((r) => setTimeout(r, 800));
  }
  return { ok: false, error: problem.slice(0, 300), code };
}

/**
 * Switch the business number on for the Cloud API (POST /{phone-number-id}/register).
 * Meta needs this once after a number is added; until then every send fails with 133010
 * "Account not registered". The PIN becomes (or must match) the number's two-step PIN.
 */
export async function registerNumber(env: Env, pin: string, fetcher: typeof fetch = fetch): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!whatsappConfigured(env)) return { ok: false, error: "WhatsApp isn't connected yet" };
  if (!/^\d{6}$/.test(pin)) return { ok: false, error: "The PIN must be 6 digits" };
  try {
    const res = await fetcher(`https://graph.facebook.com/${GRAPH_VERSION}/${env.WHATSAPP_PHONE_NUMBER_ID}/register`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", pin }),
      signal: AbortSignal.timeout(45000),
    });
    const data = (await res.json().catch(() => ({}))) as { success?: boolean; error?: { message?: string; code?: number; error_data?: { details?: string } } };
    if (res.ok && data.success !== false) return { ok: true };
    const e = data.error;
    return { ok: false, error: e ? `${e.code ?? res.status}: ${e.error_data?.details || e.message || "error"}` : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, error: String((e as Error)?.message ?? e) };
  }
}

/** The night's roster with each player's phone and first name, as reminder candidates. */
export async function candidatesFor(db: DB, sessionId: string, playerIds?: string[]): Promise<WaCandidate[]> {
  const where = playerIds
    ? and(eq(sessionPlayers.sessionId, sessionId), inArray(sessionPlayers.id, playerIds))
    : eq(sessionPlayers.sessionId, sessionId);
  if (playerIds && playerIds.length === 0) return [];
  const rows = await db
    .select({
      playerId: sessionPlayers.id,
      userId: sessionPlayers.userId,
      guestName: sessionPlayers.guestName,
      status: sessionPlayers.status,
      name: user.name,
      firstName: user.firstName,
      phone: user.phone,
    })
    .from(sessionPlayers)
    .leftJoin(user, eq(sessionPlayers.userId, user.id))
    .where(where);
  return rows.map((r) => ({
    playerId: r.playerId,
    userId: r.userId,
    name: r.name ?? r.guestName ?? "Player",
    firstName: r.firstName,
    phone: r.phone,
    status: r.status,
  }));
}

/**
 * Players who've already been sent this kind of message for this night. A failed send doesn't count, so
 * the organizer's button tries them again; the automatic check passes `countFailed` so it tries once.
 */
export async function alreadySent(
  db: DB,
  sessionId: string,
  kind: WaLogKind | WaLogKind[],
  countFailed = false,
  since?: number,
): Promise<Set<string>> {
  const kinds = Array.isArray(kind) ? kind : [kind];
  const rows = await db
    .select({ playerId: waMessages.playerId, status: waMessages.status })
    .from(waMessages)
    .where(
      and(
        eq(waMessages.sessionId, sessionId),
        inArray(waMessages.kind, kinds),
        since != null ? gte(waMessages.createdAt, since) : undefined,
      ),
    );
  return new Set(rows.filter((r) => r.playerId && (countFailed || r.status !== "failed")).map((r) => r.playerId as string));
}

type Night = { id: string; name: string; startsAt: number | null; inviteCode: string };

/** Send one kind of message to these players about this night, logging each one. */
export async function sendToPlayers(
  env: Env,
  db: DB,
  night: Night,
  kind: WaKind,
  targets: (WaCandidate & { to: string })[],
  appUrl: string,
  fetcher: typeof fetch = fetch,
  /** Log the messages under this kind instead (the automatic reminders send game_reminder). */
  logKind: WaLogKind = kind,
): Promise<{ sent: number; failed: { name: string; error: string }[] }> {
  const when = whenText(night.startsAt, timeZoneOf(env));
  const link = `${appUrl.replace(/\/$/, "")}/join/${night.inviteCode}`;
  let sent = 0;
  const failed: { name: string; error: string }[] = [];
  for (let i = 0; i < targets.length; i += PARALLEL) {
    await Promise.all(
      targets.slice(i, i + PARALLEL).map(async (p) => {
        const result = await sendTemplate(env, p.to, kind, [greetingName(p.firstName, p.name), night.name, when, link], fetcher);
        const t = now();
        await db.insert(waMessages).values({
          id: newId(),
          sessionId: night.id,
          playerId: p.playerId,
          userId: p.userId,
          kind: logKind,
          phone: p.to,
          status: result.ok ? "sent" : "failed",
          waId: result.ok ? result.waId : null,
          error: result.ok ? null : result.error,
          createdAt: t,
          updatedAt: t,
        });
        if (result.ok) sent++;
        else failed.push({ name: p.name, error: result.error });
      }),
    );
  }
  return { sent, failed };
}

/** One row per account, so two taps or two open tabs can never message someone twice. */
const profileReminderId = (userId: string) => `finish_profile:${userId}`;

/**
 * Ask these people to finish their profile. Each message is claimed in the log before it goes
 * to Meta: someone already claimed is skipped, unless their last one failed or, with `again`,
 * it was long enough ago.
 */
export async function sendProfileReminders(
  env: Env,
  db: DB,
  targets: ProfileReminderTarget[],
  { again = false, fetcher = fetch }: { again?: boolean; fetcher?: typeof fetch } = {},
): Promise<{ sent: number; failed: { name: string; error: string }[] }> {
  let sent = 0;
  const failed: { name: string; error: string }[] = [];
  const one = async (p: ProfileReminderTarget) => {
    const id = profileReminderId(p.userId);
    const t = now();
    const claimed = await db
      .insert(waMessages)
      .values({ id, userId: p.userId, kind: "finish_profile", phone: p.to, status: "queued", createdAt: t, updatedAt: t })
      .onConflictDoUpdate({
        target: waMessages.id,
        set: { status: "queued", phone: p.to, waId: null, error: null, createdAt: t, updatedAt: t },
        setWhere: again ? or(eq(waMessages.status, "failed"), lte(waMessages.createdAt, t - ASK_AGAIN_MS)) : eq(waMessages.status, "failed"),
      })
      .returning({ id: waMessages.id });
    if (claimed.length === 0) return;
    const result = await sendTemplate(env, p.to, "finish_profile", [p.first, p.missing], fetcher);
    await db
      .update(waMessages)
      .set({ status: result.ok ? "sent" : "failed", waId: result.ok ? result.waId : null, error: result.ok ? null : result.error, updatedAt: now() })
      .where(eq(waMessages.id, id));
    if (result.ok) sent++;
    else failed.push({ name: p.name, error: result.error });
  };
  for (let i = 0; i < targets.length; i += PARALLEL) await Promise.all(targets.slice(i, i + PARALLEL).map(one));
  return { sent, failed };
}

/**
 * The code in someone's welcome link. Made from the account and the number, so a second send carries the
 * same link, a new number gets a new one, and nobody can guess another player's.
 */
export async function welcomeCode(env: Env, userId: string, to: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(env.BETTER_AUTH_SECRET || "insecure-dev-secret-change-me"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`whatsapp-welcome:${userId}:${to}`)));
  return [...mac.slice(0, 6)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const welcomeId = (code: string): string => `welcome:${code}`;

/**
 * The welcome, with the link that proves WhatsApp reaches them. Each account and number gets it once;
 * `again` (an admin's button) sends it once more, until they've confirmed.
 */
export async function sendWelcome(
  env: Env,
  db: DB,
  person: { id: string; name: string; firstName: string | null; phone: string | null },
  appUrl: string,
  { again = false, fetcher = fetch }: { again?: boolean; fetcher?: typeof fetch } = {},
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!whatsappConfigured(env)) return { ok: false, error: "WhatsApp isn't connected yet" };
  const to = waRecipient(person.phone);
  if (!to) return { ok: false, error: "There's no phone number to message" };
  const code = await welcomeCode(env, person.id, to);
  const id = welcomeId(code);
  const t = now();
  // Claimed in the log first, so two taps or two tabs send one message.
  const claimed = await db
    .insert(waMessages)
    .values({ id, userId: person.id, kind: "whatsapp_welcome", phone: to, status: "queued", createdAt: t, updatedAt: t })
    .onConflictDoUpdate({
      target: waMessages.id,
      set: { status: "queued", waId: null, error: null, createdAt: t, updatedAt: t },
      setWhere: again ? or(eq(waMessages.status, "failed"), and(ne(waMessages.status, "read"), lte(waMessages.createdAt, t - 60_000))) : eq(waMessages.status, "failed"),
    })
    .returning({ id: waMessages.id });
  if (claimed.length === 0) return { ok: false, error: "They were just sent it, or have already confirmed" };
  const link = appUrl.replace(/\/$/, "") + welcomePath(code);
  const result = await sendTemplate(env, to, "whatsapp_welcome", [greetingName(person.firstName, person.name), link], fetcher);
  await db
    .update(waMessages)
    .set({ status: result.ok ? "sent" : "failed", waId: result.ok ? result.waId : null, error: result.ok ? null : result.error, updatedAt: now() })
    // Someone quick may have opened the link already.
    .where(and(eq(waMessages.id, id), eq(waMessages.status, "queued")));
  return result.ok ? { ok: true } : { ok: false, error: result.error };
}

/** They opened the link in their welcome: WhatsApp reaches them. Null when the link isn't one of ours. */
export async function confirmWelcome(db: DB, code: string): Promise<{ first: string } | null> {
  if (!/^[0-9a-f]{12}$/.test(code)) return null;
  const [m] = await db.update(waMessages).set({ status: "read", error: null, updatedAt: now() }).where(eq(waMessages.id, welcomeId(code))).returning({ userId: waMessages.userId });
  if (!m) return null;
  const [who] = m.userId ? await db.select({ name: user.name, firstName: user.firstName }).from(user).where(eq(user.id, m.userId)).limit(1) : [];
  return { first: greetingName(who?.firstName, who?.name) };
}

/**
 * "You're in": tell players just moved off the waitlist. Fire-and-forget from a
 * request (pass it to waitUntil); does nothing until WhatsApp is connected.
 */
export async function notifyOffWaitlist(env: Env, db: DB, sessionId: string, playerIds: string[], appUrl: string): Promise<void> {
  if (!whatsappConfigured(env) || playerIds.length === 0) return;
  try {
    const [night] = await db.select().from(gameSessions).where(eq(gameSessions.id, sessionId)).limit(1);
    if (!night) return;
    const players = await candidatesFor(db, sessionId, playerIds);
    const { send } = reminderTargets(players, await alreadySent(db, sessionId, "waitlist_spot_open", true));
    await sendToPlayers(env, db, night, "waitlist_spot_open", send, appUrl);
  } catch (e) {
    console.error("WhatsApp waitlist notice failed:", e);
  }
}

/**
 * The scheduled check (every 15 minutes): the day-before and morning-of reminders,
 * plus the older "N hours before" one if WHATSAPP_AUTO_REMIND_HOURS is set.
 * Each automatic send fails at most once per player: a failure isn't retried.
 */
export async function sendDueReminders(env: Env, db: DB, at = now(), fetcher: typeof fetch = fetch): Promise<number> {
  if (!whatsappConfigured(env)) return 0;
  const hours = autoRemindHours(env);
  const times = autoReminderTimes(env);
  if (hours === 0 && times.dayBefore == null && times.morning == null) return 0;
  const nights = await db
    .select()
    .from(gameSessions)
    .where(inArray(gameSessions.status, ["open", "checkin"]));
  const appUrl = env.APP_URL || "https://bhpadel.app";
  let total = 0;
  for (const night of nights) {
    const due: { logKind: WaLogKind; since?: number }[] = [];
    const scheduled = dueAutoReminder(night, at, times);
    if (scheduled) due.push({ logKind: scheduled.kind, since: scheduled.since });
    if (dueForAutoReminder(night, at, hours)) due.push({ logKind: "game_reminder" });
    if (due.length === 0) continue;
    const players = await candidatesFor(db, night.id);
    for (const d of due) {
      const { send } = reminderTargets(players, await alreadySent(db, night.id, d.logKind, true, d.since));
      if (send.length === 0) continue;
      const { sent } = await sendToPlayers(env, db, night, "game_reminder", send, appUrl, fetcher, d.logKind);
      total += sent;
    }
  }
  return total;
}

// ---------------------------------------------------------------------------
// Webhooks

/** Meta signs each webhook with the app secret: X-Hub-Signature-256: sha256=<hex HMAC of the raw body>. */
export async function validSignature(appSecret: string, rawBody: string, header: string | null | undefined): Promise<boolean> {
  if (!header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(appSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7).toLowerCase();
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

interface StatusUpdate {
  id?: string;
  status?: string;
  errors?: { code?: number; title?: string; message?: string; error_data?: { details?: string } }[];
}

/** Pull the message status updates out of a webhook payload. */
export function statusUpdates(payload: unknown): StatusUpdate[] {
  const out: StatusUpdate[] = [];
  const entries = (payload as { entry?: { changes?: { value?: { statuses?: StatusUpdate[] } }[] }[] })?.entry ?? [];
  for (const e of entries) for (const ch of e.changes ?? []) for (const s of ch.value?.statuses ?? []) out.push(s);
  return out;
}

/** Apply delivered / read / failed receipts to the log. Returns how many messages changed. */
export async function applyStatuses(db: DB, updates: StatusUpdate[]): Promise<number> {
  let changed = 0;
  for (const u of updates) {
    if (!u.id || !u.status) continue;
    const [row] = await db.select().from(waMessages).where(eq(waMessages.waId, u.id)).limit(1);
    if (!row) continue;
    const next = nextStatus(row.status, u.status);
    if (!next) continue;
    const err = u.errors?.[0];
    await db
      .update(waMessages)
      .set({
        status: next,
        error: next === "failed" && err ? `${err.code ?? ""}: ${err.error_data?.details || err.message || err.title || "failed"}`.slice(0, 300) : row.error,
        updatedAt: now(),
      })
      .where(eq(waMessages.id, row.id));
    changed++;
  }
  return changed;
}
