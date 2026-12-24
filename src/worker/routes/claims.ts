import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { MAX_CLAIM_MISSES, MAX_OPEN_REQUESTS, publicName, rankClaims } from "../../shared/claim";
import type { ClaimInfo, ClaimPlayer } from "../../shared/claim";
import { canTextSignInCode, isPhoneAccountEmail, normalizePhone, phoneAccountEmail } from "../../shared/phone";
import { claimMisses, claimRequests, gameSessions, playerResults, sessionPlayers, shareCards, user } from "../db/schema";
import { loadSessionByCode, type DB } from "../lib/detail";
import { phoneTakenByAnother } from "../lib/phoneOwner";
import { newId, now, trimmed } from "../lib/util";
import { isAdminEmail } from "./admins";
import type { ApiCtx } from "./context";

// Claiming a profile from a sign-up night's link. Tapping a name signs nobody in:
// the person types their own number, and only if it is the one on that account do they
// get a sign-in code texted to it (Better Auth's phone sign-in, as everywhere else).
// Any other number becomes a request the organizer approves; approving only changes the
// number on the account, so the code is still needed after that.

export const claimRoutes = new Hono<ApiCtx>();

type Entry = ClaimPlayer & { userId: string };

/** Everyone with an account who has a scored game on a finished night. Tests are cancelled nights, and guests have no account. */
async function claimEntries(db: DB, nightId: string): Promise<Entry[]> {
  const rows = await db
    .select({
      userId: user.id,
      id: sql<string>`min(${sessionPlayers.id})`,
      firstName: user.firstName,
      lastName: user.lastName,
      name: user.name,
      verified: user.phoneVerified,
      points: sql<number>`sum(${playerResults.pointsFor})`,
      games: sql<number>`count(*)`,
      nights: sql<number>`count(distinct ${playerResults.sessionId})`,
    })
    .from(playerResults)
    .innerJoin(gameSessions, and(eq(gameSessions.id, playerResults.sessionId), eq(gameSessions.status, "complete")))
    .innerJoin(sessionPlayers, eq(sessionPlayers.id, playerResults.playerId))
    .innerJoin(user, eq(user.id, sessionPlayers.userId))
    .groupBy(user.id);
  const here = await db
    .select({ userId: sessionPlayers.userId })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.sessionId, nightId), isNotNull(sessionPlayers.userId), sql`${sessionPlayers.status} != 'dropped'`));
  const signedUp = new Set(here.map((r) => r.userId));
  const entries = rows.map((r) => {
    const [first, ...rest] = r.name.trim().split(/\s+/);
    return {
      userId: r.userId,
      id: r.id,
      name: publicName(r.firstName || first, r.firstName ? r.lastName : rest.join(" ")),
      points: Number(r.points),
      games: Number(r.games),
      nights: Number(r.nights),
      claimed: r.verified || signedUp.has(r.userId),
    };
  });
  return rankClaims(entries) as Entry[];
}

/** The claim list of a sign-up night, or null when the link is for anything else. */
async function claimNight(db: DB, code: string) {
  const loaded = await loadSessionByCode(db, code);
  return loaded && loaded.session.profileNight && loaded.session.status === "open" ? loaded.session : null;
}

claimRoutes.get("/join/:code/claims", async (c) => {
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  if (!night) return c.json({ error: "Nothing to claim on this link" }, 404);
  const entries = await claimEntries(db, night.id);
  const u = c.get("user");
  let admin: ClaimInfo["admin"] = null;
  if (u?.isAdmin) {
    const open = await db
      .select({ r: claimRequests, player: user.name })
      .from(claimRequests)
      .innerJoin(user, eq(user.id, claimRequests.userId))
      .where(eq(claimRequests.status, "open"))
      .orderBy(asc(claimRequests.createdAt));
    const [card] = await db.select({ hash: shareCards.hash }).from(shareCards).where(eq(shareCards.sessionId, night.id)).limit(1);
    admin = {
      requests: open.map(({ r, player }) => ({ id: r.id, player, name: r.name, phone: r.phone, createdAt: r.createdAt })),
      cardHash: card?.hash ?? null,
    };
  }
  const info: ClaimInfo = {
    // Only these fields leave the server: this list opens without signing in.
    players: entries.map(({ id, name, points, games, nights, claimed }) => ({ id, name, points, games, nights, claimed })),
    you: entries.find((e) => e.userId === u?.id)?.id ?? null,
    admin,
  };
  return c.json(info, 200, { "cache-control": "no-store" });
});

const today = () => new Date().toISOString().slice(0, 10);

/** Is this the number on that player's account? Says yes or no, never the number. */
claimRoutes.post("/join/:code/claims/check", async (c) => {
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  if (!night) return c.json({ error: "Nothing to claim on this link" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const phone = normalizePhone(body.phone);
  if (!canTextSignInCode(phone)) return c.json({ error: "Enter a 10-digit US mobile number, or pick your country" }, 400);
  const entry = (await claimEntries(db, night.id)).find((e) => e.id === body.player);
  if (!entry) return c.json({ error: "That player isn't on the list any more" }, 404);
  const key = and(eq(claimMisses.userId, entry.userId), eq(claimMisses.day, today()));
  const [tries] = await db.select().from(claimMisses).where(key).limit(1);
  if ((tries?.misses ?? 0) >= MAX_CLAIM_MISSES) return c.json({ match: false });
  const [account] = await db.select({ phone: user.phone }).from(user).where(eq(user.id, entry.userId)).limit(1);
  if (normalizePhone(account?.phone ?? "") === phone) return c.json({ match: true });
  await db
    .insert(claimMisses)
    .values({ userId: entry.userId, day: today(), misses: 1 })
    .onConflictDoUpdate({ target: [claimMisses.userId, claimMisses.day], set: { misses: sql`${claimMisses.misses} + 1` } });
  return c.json({ match: false });
});

/** "It's me, but that's not the number you have": the organizer decides. */
claimRoutes.post("/join/:code/claims/request", async (c) => {
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  if (!night) return c.json({ error: "Nothing to claim on this link" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const phone = normalizePhone(body.phone);
  const name = trimmed(body.name, 80);
  if (!name) return c.json({ error: "Enter your full name" }, 400);
  if (!canTextSignInCode(phone)) return c.json({ error: "Enter a 10-digit US mobile number, or pick your country" }, 400);
  const entry = (await claimEntries(db, night.id)).find((e) => e.id === body.player);
  if (!entry) return c.json({ error: "That player isn't on the list any more" }, 404);
  const open = await db
    .select()
    .from(claimRequests)
    .where(and(eq(claimRequests.userId, entry.userId), eq(claimRequests.status, "open")));
  if (open.some((r) => r.phone === phone)) return c.json({ ok: true });
  if (open.length >= MAX_OPEN_REQUESTS) return c.json({ error: "The organizer already has requests for this player. Message them directly." }, 429);
  await db.insert(claimRequests).values({ id: newId(), userId: entry.userId, name, phone, status: "open", createdAt: now(), decidedAt: null });
  return c.json({ ok: true });
});

claimRoutes.post("/admin/claims/:id", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const db = c.get("db");
  const [request] = await db.select().from(claimRequests).where(eq(claimRequests.id, c.req.param("id"))).limit(1);
  if (!request || request.status !== "open") return c.json({ error: "That request has already been answered" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.approve !== "boolean") return c.json({ error: "Say yes or no" }, 400);
  if (body.approve) {
    const [account] = await db.select().from(user).where(eq(user.id, request.userId)).limit(1);
    if (!account) return c.json({ error: "That account no longer exists" }, 404);
    // A new number is a new way in, so an organizer's account never changes hands here.
    if (account.isAdmin || isAdminEmail(c.env.ADMIN_EMAILS, account.email)) return c.json({ error: "That's an organizer's account. Change its number from Members." }, 400);
    if (await phoneTakenByAnother(db, request.phone, account.id)) {
      return c.json({ error: "Another account already has that number. Sort that one out in Members first." }, 409);
    }
    await db
      .update(user)
      .set({
        phone: request.phone,
        phoneVerified: false,
        // A phone account's stand-in email is made from its number; the old one would block whoever has that number.
        ...(isPhoneAccountEmail(account.email) ? { email: phoneAccountEmail(request.phone) } : {}),
        updatedAt: new Date(),
      })
      .where(eq(user.id, account.id));
    // Anyone else asking for the same profile is answered by this too.
    await db
      .update(claimRequests)
      .set({ status: "declined", decidedAt: now() })
      .where(and(eq(claimRequests.userId, account.id), eq(claimRequests.status, "open")));
    await db.delete(claimMisses).where(eq(claimMisses.userId, account.id));
  }
  await db
    .update(claimRequests)
    .set({ status: body.approve ? "approved" : "declined", decidedAt: now() })
    .where(eq(claimRequests.id, request.id));
  return c.json({ ok: true });
});

// The link picture: drawn in an admin's browser, kept in the database, read by chat apps.
const MAX_CARD_BYTES = 1_000_000;

claimRoutes.put("/join/:code/card", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  if (!night) return c.json({ error: "Nothing to claim on this link" }, 404);
  const bytes = new Uint8Array(await c.req.arrayBuffer());
  const png = [0x89, 0x50, 0x4e, 0x47].every((b, i) => bytes[i] === b);
  if (!png || bytes.length > MAX_CARD_BYTES) return c.json({ error: "That isn't a picture we can use" }, 400);
  const hash = trimmed(c.req.query("hash"), 20) ?? "";
  await c.env.DB.prepare("INSERT OR REPLACE INTO share_cards (session_id, data, hash, updated_at) VALUES (?, ?, ?, ?)").bind(night.id, bytes, hash, now()).run();
  return c.json({ ok: true });
});

claimRoutes.get("/join/:code/card", async (c) => {
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  const card = night ? await c.env.DB.prepare("SELECT data FROM share_cards WHERE session_id = ?").bind(night.id).first<{ data: number[] }>() : null;
  if (!card) return c.redirect("/og-profile.png", 302);
  return c.body(new Uint8Array(card.data), 200, { "content-type": "image/png", "cache-control": "public, max-age=3600", "x-content-type-options": "nosniff" });
});
