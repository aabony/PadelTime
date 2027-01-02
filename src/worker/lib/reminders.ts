import { and, desc, eq, gte, inArray, lte, ne } from "drizzle-orm";
import type { Env } from "../env";
import { gameSessions, nightReminders, user, waMessages } from "../db/schema";
import { parseGender } from "../../shared/genders";
import { isProfileComplete } from "../../shared/profile";
import type { NotifyWay } from "../../shared/notify";
import { dueNow, isReminderKind, kindsFor, PAY_GAP_MS, paymentRemindAt, PROFILE_GAP_MS, REMINDER_GAP_MS, type ReminderKind } from "../../shared/reminders";
import { greetingName, REMINDER_KINDS, reminderTargets, whenText, type WaCandidate, type WaTarget } from "../../shared/whatsapp";
import { loadPlayers, type DB, type SessionRow } from "./detail";
import { textPlayer, textsConfig } from "./gameTexts";
import { emailAboutNight } from "./nightEmails";
import { stillOwes } from "./payments";
import { now } from "./util";
import { alreadySent, candidatesFor, sendLogged, sendTemplate, sendToPlayers, timeZoneOf, whatsappConfigured, type SendResult } from "./whatsapp";

export interface Audience {
  send: WaTarget[];
  noPhone: string[];
  /** They switched these messages off. */
  off: string[];
}

/** The ways a payment reminder can go out today. Everything else an organizer sends is WhatsApp only. */
export const payWays = (env: Env): NotifyWay[] => [...(whatsappConfigured(env) ? (["whatsapp"] as const) : []), ...(textsConfig(env) ? (["sms"] as const) : []), "email"];

/**
 * "Your spot isn't paid yet": on WhatsApp, and by SMS to who asked for that. Email is only the
 * backup, for whoever neither of those reached. One line in the log per player,
 * whichever way it went, so nobody is reminded twice because they're not on WhatsApp.
 */
export async function sendPaymentReminder(env: Env, db: DB, night: SessionRow, targets: WaTarget[], appUrl: string, fetcher: typeof fetch = fetch) {
  const link = `${appUrl.replace(/\/$/, "")}/join/${night.inviteCode}`;
  const when = whenText(night.startsAt, timeZoneOf(env));
  const at = now();
  return sendLogged(db, night.id, "payment_reminder", targets, async (p): Promise<SendResult> => {
    const texted = !!p.ways.sms && (await textPlayer(env, db, night, "payment", { userId: p.userId, phone: p.ways.sms }, `payment:${night.id}:${p.playerId}:${at}`, fetcher));
    const wa = p.ways.whatsapp ? await sendTemplate(env, p.ways.whatsapp, "payment_reminder", [greetingName(p.firstName, p.name), night.name, when, link], fetcher) : null;
    if (wa?.ok) return wa;
    if (wa) console.error("WhatsApp payment reminder failed:", wa.error);
    if (texted || (p.ways.email && (await emailAboutNight(env, db, night.id, "payment_reminder", [p.playerId], fetcher)).size > 0)) return { ok: true, waId: null };
    return wa ?? { ok: false, error: p.ways.email ? "The email couldn't be sent" : "The text couldn't be sent" };
  });
}

/** Who gets this reminder if it goes out now. */
export async function audienceFor(env: Env, db: DB, night: SessionRow, kind: ReminderKind, at = now(), gap = REMINDER_GAP_MS): Promise<Audience> {
  let players = await candidatesFor(db, night.id);
  const unfinished = new Set<string>();
  let skip: Set<string>;
  if (kind === "finish_profile") {
    const ids = players.flatMap((p) => (p.userId ? [p.userId] : []));
    // 100 bound values a statement.
    for (let i = 0; i < ids.length; i += 90) {
      for (const a of await db.select().from(user).where(inArray(user.id, ids.slice(i, i + 90)))) {
        if (!isProfileComplete({ ...a, gender: parseGender(a.gender) })) unfinished.add(a.id);
      }
    }
    players = players.filter((p) => p.userId && unfinished.has(p.userId));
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
    skip = await alreadySent(db, night.id, kind === "game_reminder" ? REMINDER_KINDS : kind, false, at - gap);
  }
  const names = (list: WaCandidate[]) => list.map((p) => p.name);
  const { send, noPhone, off } = kind === "payment_reminder" ? reminderTargets(players, skip, false, "payments", payWays(env)) : reminderTargets(players, skip);
  return { send, noPhone: names(noPhone), off: names(off) };
}

export async function sendReminder(env: Env, db: DB, night: SessionRow, kind: ReminderKind, audience: Audience, appUrl: string, fetcher: typeof fetch = fetch) {
  if (kind === "payment_reminder") return sendPaymentReminder(env, db, night, audience.send, appUrl, fetcher);
  if (kind !== "finish_profile") return sendToPlayers(env, db, night, kind, audience.send, appUrl, fetcher);
  return sendLogged(db, night.id, "finish_profile", audience.send, (p) =>
    // The link is in the template's own text, so the name is its only value.
    sendTemplate(env, p.to, "finish_profile", [greetingName(p.firstName, p.name)], fetcher),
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
    const { sent, failed } = await sendReminder(env, db, night, kind, await audienceFor(env, db, night, kind, at), env.APP_URL || "https://bhpadel.app", fetcher);
    await db.update(nightReminders).set({ status: "sent", sent, failed: failed.length }).where(eq(nightReminders.id, r.id));
    total += sent;
  }
  return total;
}

/**
 * The scheduled check: the automatic payment reminder, once per night, to whoever still owes.
 * People who join later see how to pay as they join, so they don't get it.
 */
export async function sendAutoPaymentReminders(env: Env, db: DB, at = now(), fetcher: typeof fetch = fetch): Promise<number> {
  const nights = await db.select().from(gameSessions).where(inArray(gameSessions.status, ["open", "checkin"]));
  let total = 0;
  for (const night of nights) {
    const due = paymentRemindAt(night, timeZoneOf(env));
    // A game made after that moment: everyone in it has just been shown how to pay.
    if (due == null || night.createdAt > due || dueNow(due, at, night) !== "send") continue;
    // Its own line in the list, claimed first so two checks at once can't both send it. Moving the game or the setting makes a new one.
    const id = `pay:${night.id}:${due}`;
    const claimed = await db
      .insert(nightReminders)
      .values({ id, sessionId: night.id, kind: "payment_reminder", sendAt: due, status: "sending", createdAt: at })
      .onConflictDoNothing()
      .returning({ id: nightReminders.id });
    if (claimed.length === 0) continue;
    const { send } = await audienceFor(env, db, night, "payment_reminder", at, PAY_GAP_MS);
    const { sent, failed } = await sendPaymentReminder(env, db, night, send, env.APP_URL || "https://bhpadel.app", fetcher);
    await db.update(nightReminders).set({ status: "sent", sent, failed: failed.length }).where(eq(nightReminders.id, id));
    total += sent;
  }
  return total;
}

/** The latest message to each player for this night, when it couldn't be sent. */
export async function problemsFor(db: DB, sessionId: string): Promise<{ name: string; error: string }[]> {
  const rows = await db.select().from(waMessages).where(and(eq(waMessages.sessionId, sessionId), ne(waMessages.kind, "request_confirm"))).orderBy(desc(waMessages.createdAt)).limit(300);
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
