import { and, eq, inArray, isNotNull, ne, sql } from "drizzle-orm";
import { gameSessions, joinRequests, sessionPlayers, textMessages, user } from "../db/schema";
import type { Env } from "../env";
import { accountText, mayTextAt, newGameText, textStatus, textTargets, TEXTS_FROM_HOUR, type NotifyChoice, type TextCandidate } from "../../shared/gameTexts";
import { nextStatus, reminderTargets, whenText } from "../../shared/whatsapp";
import type { DB, SessionRow } from "./detail";
import { now } from "./util";
import { candidatesFor, timeZoneOf } from "./whatsapp";

// Texts about new games, through Twilio's Messaging API. Sign-in codes go
// through Twilio Verify instead (sms.ts) and need none of this. Nothing here
// throws on a failed send: it's logged on the message and shown to the admin.

const ATTEMPT_TIMEOUT_MS = 8000;
const PARALLEL = 5;
/** Texts per request: what a Worker can comfortably do in one go. The page asks again for the rest. */
export const TEXT_BATCH = 40;
/** Twilio: they replied STOP. */
const OPTED_OUT = 21610;

interface TextsConfig {
  accountSid: string;
  authToken: string;
  serviceSid: string;
}

/** Null until the Messaging Service (the one the carriers approved) is set up. */
export function textsConfig(env: Env): TextsConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = env.TWILIO_MESSAGING_SERVICE_SID?.trim();
  return accountSid && authToken && serviceSid ? { accountSid, authToken, serviceSid } : null;
}

export const appUrlOf = (env: Env): string => (env.APP_URL || "https://bhpadel.app").replace(/\/+$/, "");

type Sent = { ok: true; sid: string } | { ok: false; error: string; code?: number; unsure?: true };

/** One text. Never retried: without an answer from Twilio it may still have gone out (`unsure`), and nobody should get it twice. */
export async function sendText(config: TextsConfig, to: string, body: string, statusUrl: string | null, fetcher: typeof fetch = fetch): Promise<Sent> {
  try {
    const res = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.accountSid)}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${config.accountSid}:${config.authToken}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, MessagingServiceSid: config.serviceSid, Body: body, ...(statusUrl ? { StatusCallback: statusUrl } : {}) }).toString(),
      signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; code?: number; message?: string };
    if (res.ok && data.sid) return { ok: true, sid: data.sid };
    return { ok: false, error: `${data.code ?? res.status}: ${data.message ?? "error"}`.slice(0, 300), code: data.code };
  } catch (e) {
    return { ok: false, unsure: true, error: String((e as Error)?.message ?? e).slice(0, 300) };
  }
}

export const announcementText = (env: Env, night: SessionRow): string =>
  newGameText({ name: night.name, when: night.startsAt == null ? "" : whenText(night.startsAt, timeZoneOf(env)), venue: night.venue }, `${appUrlOf(env)}/join/${night.inviteCode}`);

/** Why this night can't be announced right now, or null. */
export function announceBlocked(night: Pick<SessionRow, "status" | "profileNight" | "startsAt">, at: number, timeZone: string): string | null {
  if (night.status !== "open" || night.profileNight) return "Open sign-up first, then announce the game.";
  if (night.startsAt == null) return "Set the date and time in Settings first.";
  if (night.startsAt <= at) return "This game has already started.";
  if (!mayTextAt(at, timeZone)) return `Texts about new games can only go out from ${TEXTS_FROM_HOUR} AM to 8 PM. Come back then.`;
  return null;
}

export async function announcementFor(db: DB, sessionId: string, skipFailed = false) {
  const people: (TextCandidate & NotifyChoice)[] = await db
    .select({ id: user.id, name: user.name, phone: user.phone, phoneVerified: user.phoneVerified, gameWhatsapp: user.gameWhatsapp, gameTexts: user.gameTexts, gameEmail: sql<boolean | null>`${user.gameEmail} = 1 AND ${user.gameEmailFor} = lower(${user.email})`.mapWith(Boolean) })
    .from(user);
  const inGame = await db
    .select({ userId: sessionPlayers.userId })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.sessionId, sessionId), isNotNull(sessionPlayers.userId)));
  // The texts about someone's spot or payment are in the same table.
  const log = (await db.select().from(textMessages).where(eq(textMessages.sessionId, sessionId))).filter((m) => m.id.startsWith("new_game:"));
  const told = log.filter((m) => skipFailed || m.status !== "failed").map((m) => m.userId);
  const asked = await db.select({ userId: joinRequests.userId }).from(joinRequests).where(eq(joinRequests.sessionId, sessionId));
  // Someone who dropped out, asked to join or was turned down is skipped too: they know about the game.
  const skip = new Set([...told, ...inGame.flatMap((p) => p.userId ?? []), ...asked.map((r) => r.userId)]);
  return { people, log, targets: textTargets(people, skip) };
}

const messageId = (sessionId: string, userId: string) => `new_game:${sessionId}:${userId}`;

/** Text one batch. Each message is claimed in the log first, so two taps or two open tabs never text anyone twice. */
export async function announce(env: Env, db: DB, night: SessionRow, targets: (TextCandidate & { phone: string })[], fetcher: typeof fetch = fetch): Promise<{ sent: number; failed: number }> {
  const config = textsConfig(env);
  if (!config) return { sent: 0, failed: 0 };
  const body = announcementText(env, night);
  const byId = new Map(targets.map((p) => [messageId(night.id, p.id), p]));
  const claimed: string[] = [];
  const ids = [...byId.keys()];
  // D1 takes 100 bound values a statement.
  for (let i = 0; i < ids.length; i += 10) {
    const t = now();
    const rows = await db
      .insert(textMessages)
      .values(ids.slice(i, i + 10).map((id) => ({ id, sessionId: night.id, userId: byId.get(id)!.id, phone: byId.get(id)!.phone, status: "queued", createdAt: t, updatedAt: t })))
      .onConflictDoUpdate({ target: textMessages.id, set: { status: "queued", sid: null, error: null, updatedAt: t }, setWhere: eq(textMessages.status, "failed") })
      .returning({ id: textMessages.id });
    claimed.push(...rows.map((r) => r.id));
  }
  let sent = 0;
  let failed = 0;
  for (let i = 0; i < claimed.length; i += PARALLEL) {
    await Promise.all(
      claimed.slice(i, i + PARALLEL).map(async (id) => {
        const p = byId.get(id)!;
        const r = await sendText(config, p.phone, body, `${appUrlOf(env)}/api/texts/status?m=${encodeURIComponent(id)}`, fetcher);
        if (r.ok) sent++;
        else failed++;
        // Unsure: it stays queued, so it isn't offered again, until Twilio's own update says how it went.
        // Only while still queued: Twilio's own update can get here first.
        await db
          .update(textMessages)
          .set(r.ok ? { status: "sent", sid: r.sid, updatedAt: now() } : { status: r.unsure ? "queued" : "failed", error: r.error, updatedAt: now() })
          .where(and(eq(textMessages.id, id), eq(textMessages.status, "queued")));
        if (!r.ok && r.code === OPTED_OUT) await switchOff(db, p.id, p.phone);
      }),
    );
  }
  return { sent, failed };
}

/** They replied STOP, which stops every text: their switches in the app say so too. */
async function switchOff(db: DB, userId: string, phone: string): Promise<void> {
  const them = and(eq(user.id, userId), eq(user.phone, phone));
  await db.update(user).set({ gameTexts: false, gameTextsAt: now() }).where(and(them, ne(user.gameTexts, false)));
  await db
    .update(user)
    .set({ notify: sql`json_set(coalesce(${user.notify}, '{}'), '$.status_sms', json('false'), '$.payments_sms', json('false'))`, notifySmsAt: now() })
    .where(and(them, sql`(json_extract(${user.notify}, '$.status_sms') = 1 OR json_extract(${user.notify}, '$.payments_sms') = 1)`));
}

/** One text about a spot or a payment. `id` is its row in the log: nothing goes out when that one exists. */
export async function textPlayer(
  env: Env,
  db: DB,
  night: Pick<SessionRow, "id" | "name" | "startsAt" | "inviteCode">,
  kind: "approved" | "off_waitlist" | "payment",
  p: { userId: string | null; phone: string },
  id: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  const config = textsConfig(env);
  if (!config || !p.userId) return false;
  const t = now();
  const mine = await db
    .insert(textMessages)
    .values({ id, sessionId: night.id, userId: p.userId, phone: p.phone, status: "queued", createdAt: t, updatedAt: t })
    .onConflictDoNothing()
    .returning({ id: textMessages.id });
  if (mine.length === 0) return false;
  const body = accountText(kind, { name: night.name, when: night.startsAt == null ? "" : whenText(night.startsAt, timeZoneOf(env)) }, `${appUrlOf(env)}/join/${night.inviteCode}`);
  const r = await sendText(config, p.phone, body, `${appUrlOf(env)}/api/texts/status?m=${encodeURIComponent(id)}`, fetcher);
  await db
    .update(textMessages)
    .set(r.ok ? { status: "sent", sid: r.sid, updatedAt: now() } : { status: r.unsure ? "queued" : "failed", error: r.error, updatedAt: now() })
    .where(and(eq(textMessages.id, id), eq(textMessages.status, "queued")));
  if (!r.ok && r.code === OPTED_OUT) await switchOff(db, p.userId, p.phone);
  return r.ok;
}

/** "You're approved" or "a spot opened", to the ones who want that by SMS, and who got it. Nothing here throws. */
export async function textAboutSpot(env: Env, db: DB, sessionId: string, kind: "approved" | "off_waitlist", playerIds: string[], fetcher: typeof fetch = fetch): Promise<Set<string>> {
  const reached = new Set<string>();
  if (!textsConfig(env) || playerIds.length === 0) return reached;
  try {
    const [night] = await db.select().from(gameSessions).where(eq(gameSessions.id, sessionId)).limit(1);
    if (!night || night.profileNight) return reached;
    const { send } = reminderTargets(await candidatesFor(db, sessionId, playerIds), new Set(), false, "status", ["sms"]);
    for (const p of send) if (await textPlayer(env, db, night, kind, { userId: p.userId, phone: p.ways.sms! }, `${kind}:${sessionId}:${p.playerId}`, fetcher)) reached.add(p.playerId);
  } catch (e) {
    console.error(`Text (${kind}) failed:`, e);
  }
  return reached;
}

/** Twilio's update on one text: sent, delivered, or why not. */
export async function applyTextStatus(db: DB, id: string, form: Record<string, string>): Promise<void> {
  const incoming = textStatus(form.MessageStatus ?? "");
  const [row] = await db.select().from(textMessages).where(eq(textMessages.id, id)).limit(1);
  // A late update about an earlier try says nothing about this one.
  if (!row || !incoming || (row.sid && form.MessageSid !== row.sid)) return;
  if (incoming === "failed" && Number(form.ErrorCode) === OPTED_OUT) await switchOff(db, row.userId, row.phone);
  const status = nextStatus(row.status, incoming);
  if (!status) return;
  await db
    .update(textMessages)
    .set({ status, error: status === "failed" ? `Twilio error ${form.ErrorCode || "unknown"}` : null, updatedAt: now() })
    .where(and(eq(textMessages.id, id), inArray(textMessages.status, [row.status])));
}

/** Twilio signs each request: base64 HMAC-SHA1, keyed with the auth token, of the address and the sorted form fields. */
export async function validTwilioSignature(authToken: string, url: string, form: Record<string, string>, header: string | null | undefined): Promise<boolean> {
  if (!header) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["verify"]);
  let signature: Uint8Array<ArrayBuffer>;
  try {
    signature = Uint8Array.from(atob(header), (ch) => ch.charCodeAt(0));
  } catch {
    return false;
  }
  const signed = url + Object.keys(form).sort().map((k) => k + form[k]).join("");
  return crypto.subtle.verify("HMAC", key, signature, enc.encode(signed));
}
