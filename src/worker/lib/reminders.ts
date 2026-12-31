import { and, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import type { Env } from "../env";
import { gameSessions, nightReminders, user, waMessages } from "../db/schema";
import { parseGender } from "../../shared/genders";
import { isProfileComplete, listWords, stillMissing } from "../../shared/profile";
import { dueNow, isReminderKind, kindsFor, PROFILE_GAP_MS, REMINDER_GAP_MS, type ReminderKind } from "../../shared/reminders";
import { greetingName, REMINDER_KINDS, reminderTargets, type WaCandidate } from "../../shared/whatsapp";
import { loadPlayers, type DB, type SessionRow } from "./detail";
import { stillOwes } from "./payments";
import { now } from "./util";
import { alreadySent, candidatesFor, sendLogged, sendTemplate, sendToPlayers, whatsappConfigured, type SendResult } from "./whatsapp";

type Target = WaCandidate & { to: string };
export interface Audience {
  send: Target[];
  noPhone: string[];
  /** finish_profile: what each account is missing, by account id. */
  missing: Map<string, string>;
}

/** Who gets this reminder if it goes out now. */
export async function audienceFor(db: DB, night: SessionRow, kind: ReminderKind, at = now()): Promise<Audience> {
  let players = await candidatesFor(db, night.id);
  const missing = new Map<string, string>();
  let skip: Set<string>;
  if (kind === "finish_profile") {
    const ids = players.flatMap((p) => (p.userId ? [p.userId] : []));
    // 100 bound values a statement.
    for (let i = 0; i < ids.length; i += 90) {
      for (const a of await db.select().from(user).where(inArray(user.id, ids.slice(i, i + 90)))) {
        const profile = { ...a, gender: parseGender(a.gender) };
        if (!isProfileComplete(profile)) missing.set(a.id, listWords(stillMissing(profile)) || "first and last name");
      }
    }
    players = players.filter((p) => p.userId && missing.has(p.userId));
    // Whichever night asked them last.
    const asked = await db
      .select({ userId: waMessages.userId, phone: waMessages.phone })
      .from(waMessages)
      .where(and(eq(waMessages.kind, "finish_profile"), ne(waMessages.status, "failed"), gte(waMessages.createdAt, at - PROFILE_GAP_MS)));
    const seen = new Set(asked.flatMap((a) => [a.userId, a.phone]));
    skip = new Set(players.filter((p) => seen.has(p.userId) || seen.has((p.phone ?? "").replace(/\D/g, ""))).map((p) => p.playerId));
  } else {
    if (kind === "payment_reminder") {
      const owing = await stillOwes(db, night, await loadPlayers(db, night.id));
      players = players.filter((p) => owing.has(p.playerId));
    }
    skip = await alreadySent(db, night.id, kind === "game_reminder" ? REMINDER_KINDS : kind, false, at - REMINDER_GAP_MS);
  }
  const { send, noPhone } = reminderTargets(players, skip);
  return { send, noPhone: noPhone.map((p) => p.name), missing };
}

/** When Meta last said the shorter wording isn't approved (per isolate), so it isn't tried for every person. */
let shortRefusedAt = 0;

/** The shorter wording once Meta has approved it, the longer approved one until then. */
export async function sendProfileMessage(env: Env, to: string, first: string, missing: string, fetcher: typeof fetch = fetch): Promise<SendResult> {
  if (now() - shortRefusedAt > 10 * 60_000) {
    const r = await sendTemplate(env, to, "finish_profile_short", [first], fetcher);
    // 132001: no approved template by that name.
    if (r.ok || !r.error.startsWith("132001")) return r;
    shortRefusedAt = now();
  }
  return sendTemplate(env, to, "finish_profile", [first, missing], fetcher);
}

export async function sendReminder(env: Env, db: DB, night: SessionRow, kind: ReminderKind, audience: Audience, appUrl: string, fetcher: typeof fetch = fetch) {
  if (kind !== "finish_profile") return sendToPlayers(env, db, night, kind, audience.send, appUrl, fetcher);
  return sendLogged(db, night.id, "finish_profile", audience.send, (p) =>
    sendProfileMessage(env, p.to, greetingName(p.firstName, p.name), audience.missing.get(p.userId ?? "") ?? "some details", fetcher),
  );
}

/** The scheduled check (every 15 minutes): reminders organizers planned whose time has come. */
export async function sendPlannedReminders(env: Env, db: DB, at = now(), fetcher: typeof fetch = fetch): Promise<number> {
  if (!whatsappConfigured(env)) return 0;
  const due = await db
    .select()
    .from(nightReminders)
    .where(and(eq(nightReminders.status, "planned"), lte(nightReminders.sendAt, at)))
    .orderBy(nightReminders.sendAt);
  let total = 0;
  for (const r of due) {
    const [night] = await db.select().from(gameSessions).where(eq(gameSessions.id, r.sessionId)).limit(1);
    const go = dueNow(r.sendAt, at, night ?? null) === "send" && isReminderKind(r.kind) && kindsFor(night).includes(r.kind);
    // Claimed before anything is sent, so two checks at once can't both send it.
    const claimed = await db
      .update(nightReminders)
      .set({ status: go ? "sending" : "missed" })
      .where(and(eq(nightReminders.id, r.id), eq(nightReminders.status, "planned")))
      .returning({ id: nightReminders.id });
    if (!go || claimed.length === 0) continue;
    const kind = r.kind as ReminderKind;
    const { sent, failed } = await sendReminder(env, db, night, kind, await audienceFor(db, night, kind, at), env.APP_URL || "https://bhpadel.app", fetcher);
    await db.update(nightReminders).set({ status: "sent", sent, failed: failed.length }).where(eq(nightReminders.id, r.id));
    total += sent;
  }
  return total;
}

/** The latest message to each player for this night, when it couldn't be sent. */
export async function problemsFor(db: DB, sessionId: string): Promise<{ name: string; error: string }[]> {
  const rows = await db.select().from(waMessages).where(eq(waMessages.sessionId, sessionId)).orderBy(desc(waMessages.createdAt)).limit(300);
  const names = new Map((await candidatesFor(db, sessionId)).map((p) => [p.playerId, p.name]));
  const seen = new Set<string>();
  const out: { name: string; error: string }[] = [];
  for (const m of rows) {
    const who = m.playerId ?? m.phone;
    if (seen.has(who)) continue;
    seen.add(who);
    if (m.status === "failed") out.push({ name: (m.playerId && names.get(m.playerId)) || `+${m.phone}`, error: m.error ?? "failed" });
  }
  return out;
}
