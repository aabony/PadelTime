import { and, eq, isNotNull, sql } from "drizzle-orm";
import { Hono } from "hono";
import { publicName, rankClaims } from "../../shared/claim";
import type { ClaimInfo, ClaimPlayer } from "../../shared/claim";
import { gameSessions, playerResults, sessionPlayers, shareCards, user } from "../db/schema";
import { loadSessionByCode, type DB } from "../lib/detail";
import { now, trimmed } from "../lib/util";
import type { ApiCtx } from "./context";

// Claiming a profile from a sign-up night's link is the normal sign-in: a code to a number
// or email opens the account that has it. A number or email nobody has starts a new profile.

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
    const [card] = await db.select({ hash: shareCards.hash }).from(shareCards).where(eq(shareCards.sessionId, night.id)).limit(1);
    admin = { cardHash: card?.hash ?? null };
  }
  const info: ClaimInfo = {
    // Only these fields leave the server: this list opens without signing in.
    players: entries.map(({ id, name, points, games, nights, claimed }) => ({ id, name, points, games, nights, claimed })),
    you: entries.find((e) => e.userId === u?.id)?.id ?? null,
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
