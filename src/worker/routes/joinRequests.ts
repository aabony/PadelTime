import { and, asc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import { parseGender } from "../../shared/genders";
import { normalizeLevel } from "../../shared/levels";
import { isRequestAction } from "../../shared/joinRequests";
import { joinRequests, user } from "../db/schema";
import { loadSession, loadSessionByCode } from "../lib/detail";
import { enrol } from "../lib/enrol";
import { textAboutSpot } from "../lib/gameTexts";
import { notifyApproved, requestOf } from "../lib/joinRequests";
import { now, trimmed } from "../lib/util";
import { confirmWhatsapp, sendWhatsappCheck } from "../lib/whatsappCheck";
import { inBackground } from "./context";
import type { ApiCtx } from "./context";
import { canManage } from "./sessions";

export const joinRequestRoutes = new Hono<ApiCtx>();

// The player takes their request back. It stays in the organizer's list as "can't go".
joinRequestRoutes.delete("/join/:code/request", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  if (!loaded) return c.json({ error: "That invite link doesn't exist" }, 404);
  await db
    .update(joinRequests)
    .set({ status: "cant_go", decidedAt: now(), decidedBy: u.id })
    .where(and(eq(joinRequests.sessionId, loaded.session.id), eq(joinRequests.userId, u.id), eq(joinRequests.status, "pending")));
  return c.json({ ok: true });
});

// The link in our WhatsApp message was opened. A POST, so WhatsApp fetching the link for its preview doesn't count.
joinRequestRoutes.post("/join/:code/whatsapp", async (c) => {
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  const id = trimmed((await c.req.json().catch(() => ({}))).id, 64);
  if (!loaded || !id || !(await confirmWhatsapp(db, loaded.session.id, id))) return c.json({ error: "That link isn't right" }, 404);
  return c.json({ ok: true });
});

// "Send it again", while their request waits.
joinRequestRoutes.post("/join/:code/whatsapp/send", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSessionByCode(db, c.req.param("code"));
  if (!loaded) return c.json({ error: "That invite link doesn't exist" }, 404);
  if (!loaded.session.whatsappCheck || (await requestOf(db, loaded.session.id, u.id))?.status !== "pending") return c.json({ error: "You don't have a request waiting" }, 400);
  const problem = await sendWhatsappCheck(c.env, db, loaded.session, u.id, new URL(c.req.url).origin);
  return problem ? c.json({ error: problem }, 400) : c.json({ ok: true });
});

// The organizer answers one request, or several at once.
joinRequestRoutes.post("/sessions/:id/requests", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const { session } = loaded;
  if (!(await canManage(db, session, u))) return c.json({ error: "Organizers only" }, 403);
  if (["complete", "cancelled"].includes(session.status)) return c.json({ error: "This session is over" }, 400);
  const body = await c.req.json().catch(() => ({}));
  const action = body.action;
  const ids: string[] = Array.isArray(body.ids) ? body.ids.filter((x: unknown): x is string => typeof x === "string").slice(0, 64) : [];
  if (!isRequestAction(action) || ids.length === 0) return c.json({ error: "Unknown action" }, 400);
  const mine = and(eq(joinRequests.sessionId, session.id), inArray(joinRequests.id, ids));

  if (action === "remove") {
    await db.delete(joinRequests).where(and(mine, inArray(joinRequests.status, ["pending", "declined", "cant_go"])));
    return c.json({ ok: true });
  }
  if (action !== "approve" && action !== "waitlist") {
    const status = action === "decline" ? "declined" : action;
    await db.update(joinRequests).set({ status, decidedAt: now(), decidedBy: u.id }).where(and(mine, inArray(joinRequests.status, ["pending", "declined", "cant_go"])));
    return c.json({ ok: true });
  }

  // First come first in, so the ones past the last spot are the ones who asked last.
  const rows = await db.select({ r: joinRequests, u: user }).from(joinRequests).innerJoin(user, eq(user.id, joinRequests.userId)).where(mine).orderBy(asc(joinRequests.createdAt));
  const approved: string[] = [];
  let waitlisted = 0;
  for (const { r, u: person } of rows) {
    // Taken here first, so two taps (or two admins) can't put them on twice.
    const taken = await db
      .update(joinRequests)
      .set({ status: "approved", decidedAt: now(), decidedBy: u.id })
      .where(and(eq(joinRequests.id, r.id), inArray(joinRequests.status, ["pending", "declined", "cant_go"])))
      .returning({ id: joinRequests.id });
    if (taken.length === 0) continue;
    try {
      const { playerId, status } = await enrol(c, session, person, {
        gender: parseGender(r.gender),
        level: normalizeLevel(r.level),
        partnerCode: r.partnerCode,
        joinedAt: r.createdAt,
        waitlist: action === "waitlist",
        approved: true,
      });
      if (status === "waitlist") waitlisted++;
      else approved.push(playerId);
    } catch (e) {
      await db.update(joinRequests).set({ status: r.status, decidedAt: r.decidedAt, decidedBy: r.decidedBy }).where(eq(joinRequests.id, r.id));
      throw e;
    }
  }
  // While the game is on they're standing at the courts; before it, this is the message they're waiting for.
  if (!["checkin", "active"].includes(session.status)) {
    inBackground(c, notifyApproved(c.env, db, session, approved, new URL(c.req.url).origin));
    inBackground(c, textAboutSpot(c.env, db, session.id, "approved", approved));
  }
  return c.json({ ok: true, approved: approved.length, waitlisted });
});
