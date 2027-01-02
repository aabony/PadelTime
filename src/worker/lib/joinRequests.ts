import { and, asc, eq, inArray, ne, sql } from "drizzle-orm";
import { shortName } from "../../shared/crowd";
import { parseGender } from "../../shared/genders";
import type { Gender } from "../../shared/genders";
import { levelMeta, normalizeLevel } from "../../shared/levels";
import { nightsText } from "../../shared/joinRequests";
import type { MyRequest, RequestRow } from "../../shared/joinRequests";
import { realEmail } from "../../shared/phone";
import { ownPhoto } from "../../shared/photo";
import { pageNames, pagePath } from "../../shared/playerPage";
import { reminderTargets, whenText, greetingName } from "../../shared/whatsapp";
import { gameSessions, joinRequests, sessionPlayers, user } from "../db/schema";
import type { Env } from "../env";
import type { DB, SessionRow } from "./detail";
import { deliver } from "./email";
import type { EmailContent } from "./email";
import { button, emailPage, factList, heading, paragraph, smallPrint } from "./emailLayout";
import { newId, now } from "./util";
import { linksSent, NO_TEMPLATE, whatsappState } from "./whatsappCheck";
import { alreadySent, candidatesFor, sendLogged, sendTemplate, timeZoneOf, whatsappConfigured } from "./whatsapp";

/** A sign-up night isn't a game: there's nothing to approve. */
export const needsApproval = (s: Pick<SessionRow, "approval" | "profileNight">): boolean => s.approval && !s.profileNight;

/** What a player sees of their own request. Waiting stops mattering once approval is off; a no stays a no. */
export const myRequestOn = (s: Pick<SessionRow, "approval" | "profileNight">, status: string | undefined): MyRequest | null =>
  status === "declined" || (status === "pending" && needsApproval(s)) ? status : null;

export async function requestOf(db: DB, sessionId: string, userId: string) {
  const [row] = await db
    .select()
    .from(joinRequests)
    .where(and(eq(joinRequests.sessionId, sessionId), eq(joinRequests.userId, userId)))
    .limit(1);
  return row;
}

/** Every request this person has open or was declined, by night. */
export async function requestsOf(db: DB, userId: string): Promise<Map<string, string>> {
  const rows = await db.select({ sessionId: joinRequests.sessionId, status: joinRequests.status }).from(joinRequests).where(eq(joinRequests.userId, userId));
  return new Map(rows.map((r) => [r.sessionId, r.status]));
}

export async function pendingCounts(db: DB, sessionIds: string[]): Promise<Map<string, number>> {
  if (sessionIds.length === 0) return new Map();
  const rows = await db
    .select({ sessionId: joinRequests.sessionId, n: sql<number>`count(*)` })
    .from(joinRequests)
    .where(and(inArray(joinRequests.sessionId, sessionIds), eq(joinRequests.status, "pending")))
    .groupBy(joinRequests.sessionId);
  return new Map(rows.map((r) => [r.sessionId, Number(r.n)]));
}

/** Finished nights each of the people asking about this one has played. */
async function nightsPlayed(db: DB, sessionId: string): Promise<Map<string, number>> {
  const asking = db.select({ id: joinRequests.userId }).from(joinRequests).where(eq(joinRequests.sessionId, sessionId));
  const rows = await db
    .select({ userId: sessionPlayers.userId, n: sql<number>`count(*)` })
    .from(sessionPlayers)
    .innerJoin(gameSessions, eq(gameSessions.id, sessionPlayers.sessionId))
    .where(and(inArray(sessionPlayers.userId, asking), eq(gameSessions.status, "complete"), eq(gameSessions.profileNight, false), eq(sessionPlayers.status, "checked_in")))
    .groupBy(sessionPlayers.userId);
  return new Map(rows.map((r) => [r.userId as string, Number(r.n)]));
}

/** Everyone who asked and isn't approved, first come first. For the organizer only. */
export async function loadRequests(db: DB, { id: sessionId, whatsappCheck }: Pick<SessionRow, "id" | "whatsappCheck">): Promise<RequestRow[]> {
  const rows = await db
    .select({ r: joinRequests, u: user })
    .from(joinRequests)
    .innerJoin(user, eq(user.id, joinRequests.userId))
    .where(and(eq(joinRequests.sessionId, sessionId), ne(joinRequests.status, "approved")))
    .orderBy(asc(joinRequests.createdAt));
  if (rows.length === 0) return [];
  const [nights, sentTo] = await Promise.all([nightsPlayed(db, sessionId), whatsappCheck ? linksSent(db, sessionId) : null]);
  return rows.map(({ r, u }) => ({
    id: r.id,
    userId: u.id,
    name: u.name,
    photo: ownPhoto(u.image),
    page: u.pageCode ? pagePath(pageNames(u).first, u.pageCode) : null,
    gender: parseGender(r.gender) ?? parseGender(u.gender),
    level: normalizeLevel(r.level) ?? normalizeLevel(u.level),
    status: r.status as RequestRow["status"],
    nights: nights.get(u.id) ?? 0,
    askedAt: r.createdAt,
    whatsapp: sentTo && whatsappState(u.phone, u.whatsappOkFor, sentTo.get(u.id)),
  }));
}

/** Leave a request, or ask again after taking one back or losing a spot. Says whether it's the only one waiting. */
export async function askToJoin(
  db: DB,
  sessionId: string,
  userId: string,
  picks: { gender: Gender | null; level: number | null; partnerCode: string | null },
): Promise<{ first: boolean }> {
  const fresh = { status: "pending", ...picks, createdAt: now(), decidedAt: null, decidedBy: null };
  await db
    .insert(joinRequests)
    .values({ id: newId(), sessionId, userId, ...fresh })
    .onConflictDoUpdate({ target: [joinRequests.sessionId, joinRequests.userId], set: fresh, setWhere: inArray(joinRequests.status, ["approved", "cant_go"]) });
  return { first: ((await pendingCounts(db, [sessionId])).get(sessionId) ?? 0) === 1 };
}

/** On the roster some other way (the organizer added them, or approval was switched off): the request is settled. */
export const settleRequest = (db: DB, sessionId: string, userId: string) =>
  db.update(joinRequests).set({ status: "approved", decidedAt: now() }).where(and(eq(joinRequests.sessionId, sessionId), eq(joinRequests.userId, userId)));

/** Someone who had a place is declined: they see the same answer as anyone else, and can't walk back in. */
export async function declineRequest(db: DB, sessionId: string, player: { userId: string | null; gender: string | null; level: number | null; joinedAt: number }, by: string): Promise<void> {
  if (!player.userId) return;
  const decided = { status: "declined", decidedAt: now(), decidedBy: by };
  await db
    .insert(joinRequests)
    .values({ id: newId(), sessionId, userId: player.userId, gender: player.gender, level: player.level, createdAt: player.joinedAt, ...decided })
    .onConflictDoUpdate({ target: [joinRequests.sessionId, joinRequests.userId], set: decided });
}

/** To the organizer, about the first request waiting. The next ones are on the home screen, not in their inbox. */
export function requestEmail(f: { name: string; level: string | null; nights: number; night: string; when: string; link: string; appUrl: string }): EmailContent {
  const title = `${f.name} wants to join`;
  const intro = "Approve, waitlist or decline them in the app. We tell them as soon as they're approved.";
  const facts: [string, string][] = [["Night", f.night], ...(f.when !== "game night" ? ([["When", f.when]] as [string, string][]) : []), ["Level", f.level ?? "Not set"], ["Played with us", nightsText(f.nights)]];
  const note = "You get one email when requests start waiting, not one for each person.";
  const reason = "You got this because you organize this BH Padel night.";
  return {
    subject: `${f.name} wants to join ${f.night}`,
    text: [title, intro, facts.map(([k, v]) => `${k}: ${v}`).join("\n"), `See the requests: ${f.link}`, note, `${reason}\nBH Padel, Miami`].join("\n\n"),
    html: emailPage({ appUrl: f.appUrl, title, preview: intro, body: heading(title) + paragraph(intro) + factList(facts) + button("See the requests", f.link) + smallPrint(note), reason }),
  };
}

export async function tellOrganizer(env: Env, db: DB, night: SessionRow, userId: string, fetcher: typeof fetch = fetch): Promise<void> {
  try {
    const [organizer] = await db.select({ email: user.email, verified: user.emailVerified }).from(user).where(eq(user.id, night.createdBy)).limit(1);
    const to = organizer?.verified ? realEmail(organizer.email) : "";
    const asked = (await loadRequests(db, night)).find((r) => r.userId === userId);
    if (!to || !asked) return;
    const appUrl = (env.APP_URL || "https://bhpadel.app").replace(/\/+$/, "");
    const level = levelMeta(asked.level)?.label ?? null;
    await deliver(env, to, requestEmail({ name: shortName(asked.name), level, nights: asked.nights, night: night.name, when: whenText(night.startsAt, timeZoneOf(env)), link: `${appUrl}/app/sessions/${night.id}`, appUrl }), fetcher);
  } catch (e) {
    console.error("Request email failed:", e);
  }
}

/**
 * "You're approved" on WhatsApp. Until Meta approves request_approved, the spot-opened
 * message goes out instead: it says they're in and carries the same link. Says who got it.
 */
export async function notifyApproved(env: Env, db: DB, sessionId: string, playerIds: string[], appUrl: string, fetcher: typeof fetch = fetch): Promise<Set<string>> {
  if (!whatsappConfigured(env) || playerIds.length === 0) return new Set();
  try {
    const [night] = await db.select().from(gameSessions).where(eq(gameSessions.id, sessionId)).limit(1);
    if (!night) return new Set();
    const { send } = reminderTargets(await candidatesFor(db, night.id, playerIds), await alreadySent(db, night.id, "request_approved", true), false, "status");
    const values = (p: (typeof send)[number]) => [greetingName(p.firstName, p.name), night.name, whenText(night.startsAt, timeZoneOf(env)), `${appUrl.replace(/\/$/, "")}/join/${night.inviteCode}`];
    const { reached } = await sendLogged(db, night.id, "request_approved", send, async (p) => {
      const result = await sendTemplate(env, p.to, "request_approved", values(p), fetcher);
      return result.ok || !NO_TEMPLATE.test(result.error) ? result : sendTemplate(env, p.to, "waitlist_spot_open", values(p), fetcher);
    });
    return reached;
  } catch (e) {
    console.error("WhatsApp approval notice failed:", e);
    return new Set();
  }
}
