import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { MAX_OPEN_REQUESTS, publicName, rankClaims, waysInAfterMerge } from "../../shared/claim";
import type { ClaimInfo, ClaimPlayer, ClaimStage } from "../../shared/claim";
import { namesFromLegacy, profileStage } from "../../shared/profile";
import { formatPhone, realEmail } from "../../shared/phone";
import { claimRequests, gameSessions, groups, playerResults, sessionPlayers, shareCards, user } from "../db/schema";
import { loadSessionByCode, type DB } from "../lib/detail";
import type { Env } from "../env";
import { newId, now, trimmed } from "../lib/util";
import { isAdminEmail } from "./admins";
import type { ApiCtx } from "./context";

// Claiming a profile from a sign-up night's link is the normal sign-in: a code to a number
// or email opens the account that has it. Someone who has played but signed in with a
// number or email we didn't have gets a new, empty account; they say which player they are,
// and once the organizer agrees that account is folded into the player's.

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
      .where(and(eq(claimRequests.status, "open"), isNotNull(claimRequests.requesterId)))
      .orderBy(asc(claimRequests.createdAt));
    const [card] = await db.select({ hash: shareCards.hash }).from(shareCards).where(eq(shareCards.sessionId, night.id)).limit(1);
    admin = {
      requests: open.map(({ r, player }) => ({ id: r.id, player, name: r.name, contact: r.phone.includes("@") ? r.phone : formatPhone(r.phone) })),
      cardHash: card?.hash ?? null,
    };
  }
  const you = entries.find((e) => e.userId === u?.id)?.id ?? null;
  let stage: ClaimStage = u ? "known" : "out";
  // Signed in for the first time, with nothing known about them.
  if (u && !u.isAdmin && !you && profileStage(u) === "new" && !namesFromLegacy(u.name, u.email).firstName) {
    const [asked] = await db
      .select({ id: claimRequests.id })
      .from(claimRequests)
      .where(and(eq(claimRequests.requesterId, u.id), eq(claimRequests.status, "open")))
      .limit(1);
    stage = asked ? "waiting" : "unknown";
  }
  const info: ClaimInfo = {
    // Only these fields leave the server: this list opens without signing in.
    players: entries.map(({ id, name, points, games, nights, claimed }) => ({ id, name, points, games, nights, claimed })),
    you,
    stage,
    admin,
  };
  return c.json(info, 200, { "cache-control": "no-store" });
});

/**
 * Pages opened before claiming by name was dropped still ask whether a number belongs to a
 * player. Always yes: they go on to the code, which signs them in to the account that has the
 * number, and the answer says nothing about anyone. Can go once the first sign-up night is over.
 */
claimRoutes.post("/join/:code/claims/check", (c) => c.json({ match: true }));

/** "I've played before": which player they are, for the organizer to confirm. */
claimRoutes.post("/join/:code/claims/request", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Reload this page and confirm your number or email first" }, 401);
  const db = c.get("db");
  const night = await claimNight(db, c.req.param("code"));
  if (!night) return c.json({ error: "Nothing to claim on this link" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const name = trimmed(body.name, 80);
  if (!name) return c.json({ error: "Enter your full name" }, 400);
  const entries = await claimEntries(db, night.id);
  if (u.isAdmin || entries.some((e) => e.userId === u.id)) return c.json({ error: "You already have your own profile" }, 400);
  const entry = entries.find((e) => e.id === body.player);
  if (!entry) return c.json({ error: "Pick your name from the list" }, 400);
  if (entry.claimed) return c.json({ error: "Someone has already claimed that profile. Message the organizer." }, 409);
  const open = await db.select().from(claimRequests).where(eq(claimRequests.status, "open"));
  if (open.some((r) => r.requesterId === u.id)) return c.json({ ok: true });
  if (open.filter((r) => r.userId === entry.userId).length >= MAX_OPEN_REQUESTS) {
    return c.json({ error: "The organizer already has requests for this player. Message them directly." }, 429);
  }
  await db
    .insert(claimRequests)
    .values({ id: newId(), userId: entry.userId, requesterId: u.id, name, phone: u.phone || realEmail(u.email), status: "open", createdAt: now(), decidedAt: null });
  return c.json({ ok: true });
});

/** Fold the account someone just signed in with into the player's own. Returns why not, or null when done. */
async function mergeAccounts(env: Env, db: DB, playerId: string, requesterId: string): Promise<string | null> {
  const [player] = await db.select().from(user).where(eq(user.id, playerId)).limit(1);
  const [asker] = await db.select().from(user).where(eq(user.id, requesterId)).limit(1);
  if (!player || !asker || player.id === asker.id) return "One of the two accounts no longer exists";
  // A merge hands over a way in, so an organizer's account never changes hands here.
  if ([player, asker].some((a) => a.isAdmin || isAdminEmail(env.ADMIN_EMAILS, a.email))) return "That's an organizer's account. Change it from Members.";
  if (player.phoneVerified) return "That player has signed in with their own number since. Check with them first.";
  const [[played], [organized], [owns]] = await Promise.all([
    db
      .select({ id: playerResults.id })
      .from(playerResults)
      .innerJoin(sessionPlayers, eq(sessionPlayers.id, playerResults.playerId))
      .where(eq(sessionPlayers.userId, asker.id))
      .limit(1),
    db.select({ id: gameSessions.id }).from(gameSessions).where(eq(gameSessions.createdBy, asker.id)).limit(1),
    db.select({ id: groups.id }).from(groups).where(eq(groups.ownerId, asker.id)).limit(1),
  ]);
  if (played || organized || owns) return "The account they signed in with has its own history. Sort it out in Members first.";

  const ways = waysInAfterMerge(
    { phone: player.phone, phoneVerified: player.phoneVerified, email: player.email, emailVerified: player.emailVerified },
    { phone: asker.phone, phoneVerified: asker.phoneVerified, email: asker.email, emailVerified: asker.emailVerified },
  );
  const sql = (q: string, ...v: unknown[]) => env.DB.prepare(q).bind(...v);
  // All or nothing. They stay signed in, now as the player; nights they signed up for come along.
  await env.DB.batch([
    sql("UPDATE session SET user_id = ?1 WHERE user_id = ?2", player.id, asker.id),
    sql(
      "UPDATE session_players SET user_id = ?1 WHERE user_id = ?2 AND session_id NOT IN (SELECT session_id FROM session_players WHERE user_id = ?1)",
      player.id,
      asker.id,
    ),
    sql("DELETE FROM session_players WHERE user_id = ?", asker.id),
    sql("INSERT INTO group_members (id, group_id, user_id, role, created_at) SELECT lower(hex(randomblob(16))), group_id, ?1, role, created_at FROM group_members WHERE user_id = ?2 AND group_id NOT IN (SELECT group_id FROM group_members WHERE user_id = ?1)", player.id, asker.id),
    sql("UPDATE payments SET user_id = ?1 WHERE user_id = ?2", player.id, asker.id),
    sql("UPDATE user_photos SET user_id = ?1 WHERE user_id = ?2 AND NOT EXISTS (SELECT 1 FROM user_photos WHERE user_id = ?1)", player.id, asker.id),
    // Before the player takes the number and email: no two accounts may ever share them.
    sql("DELETE FROM user WHERE id = ?", asker.id),
    // Answers they gave while waiting fill what the player's profile lacks.
    sql(
      `UPDATE user SET phone = ?2, phone_verified = ?3, email = ?4, email_verified = ?5, image = coalesce(image, ?6), dob = coalesce(dob, ?7),
         gender = coalesce(gender, ?8), level = coalesce(level, ?9), playtomic_level = coalesce(playtomic_level, ?10), updated_at = ?11 WHERE id = ?1`,
      player.id,
      ways.phone,
      ways.phoneVerified ? 1 : 0,
      ways.email,
      ways.emailVerified ? 1 : 0,
      asker.image,
      asker.dob,
      asker.gender,
      asker.level,
      asker.playtomicLevel,
      now(),
    ),
  ]);
  return null;
}

claimRoutes.post("/admin/claims/:id", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const db = c.get("db");
  const [request] = await db.select().from(claimRequests).where(eq(claimRequests.id, c.req.param("id"))).limit(1);
  if (!request || request.status !== "open" || !request.requesterId) return c.json({ error: "That request has already been answered" }, 404);
  const body = await c.req.json().catch(() => ({}));
  if (typeof body.approve !== "boolean") return c.json({ error: "Say yes or no" }, 400);
  if (body.approve) {
    const problem = await mergeAccounts(c.env, db, request.userId, request.requesterId);
    if (problem) return c.json({ error: problem }, 409);
    // Anyone else asking for the same profile is answered by this too.
    await db
      .update(claimRequests)
      .set({ status: "declined", decidedAt: now() })
      .where(and(eq(claimRequests.userId, request.userId), eq(claimRequests.status, "open")));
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
