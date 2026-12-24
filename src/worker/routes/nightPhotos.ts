import { and, count, desc, eq, inArray } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import {
  MAX_NIGHT_PHOTOS,
  NIGHT_PHOTO_MAX_BYTES,
  NIGHT_THUMB_MAX_BYTES,
  nightPhotoKey,
} from "../../shared/nightPhotos";
import type { NightPhotos } from "../../shared/nightPhotos";
import { isJpeg } from "../../shared/photo";
import { sessionPhotos, sessionPlayers, user } from "../db/schema";
import { loadSession } from "../lib/detail";
import type { SessionRow } from "../lib/detail";
import { newId, now } from "../lib/util";
import type { ApiCtx, AuthedUser } from "./context";
import { canManage } from "./sessions";

export const nightPhotoRoutes = new Hono<ApiCtx>();

type Access = { ok: true; session: SessionRow; user: AuthedUser; manages: boolean } | { ok: false; error: string; status: 401 | 403 | 404 };

/**
 * A night's photos are for the people who had a place in it and whoever runs
 * it. Not for the waitlist, people who dropped out, or anyone with the link.
 */
async function access(c: Context<ApiCtx>, sessionId: string): Promise<Access> {
  const u = c.get("user");
  if (!u) return { ok: false, error: "Sign in required", status: 401 };
  const db = c.get("db");
  const loaded = await loadSession(db, sessionId);
  if (!loaded) return { ok: false, error: "Session not found", status: 404 };
  const { session } = loaded;
  const manages = await canManage(db, session, u);
  if (!manages) {
    const [mine] = await db
      .select({ id: sessionPlayers.id })
      .from(sessionPlayers)
      .where(and(eq(sessionPlayers.sessionId, session.id), eq(sessionPlayers.userId, u.id), inArray(sessionPlayers.status, ["confirmed", "checked_in"])))
      .limit(1);
    if (!mine) return { ok: false, error: "Only people from this night can see its photos", status: 403 };
  }
  return { ok: true, session, user: u, manages };
}

nightPhotoRoutes.get("/sessions/:id/photos", async (c) => {
  const a = await access(c, c.req.param("id"));
  if (!a.ok) return c.json({ error: a.error }, a.status);
  const rows = await c
    .get("db")
    .select({ id: sessionPhotos.id, userId: sessionPhotos.userId, by: user.name })
    .from(sessionPhotos)
    .leftJoin(user, eq(user.id, sessionPhotos.userId))
    .where(eq(sessionPhotos.sessionId, a.session.id))
    .orderBy(desc(sessionPhotos.createdAt), sessionPhotos.id);
  const body: NightPhotos = {
    photos: rows.map((r) => ({ id: r.id, by: r.by, canDelete: a.manages || r.userId === a.user.id })),
    canAdd: a.session.status === "complete" && rows.length < MAX_NIGHT_PHOTOS,
  };
  return c.json(body);
});

// Add one photo: a form with the picture ("photo") and its small copy ("thumb").
nightPhotoRoutes.post("/sessions/:id/photos", async (c) => {
  const a = await access(c, c.req.param("id"));
  if (!a.ok) return c.json({ error: a.error }, a.status);
  const { session } = a;
  if (session.status !== "complete") return c.json({ error: "Photos can be added once the night is over" }, 400);
  const bucket = c.env.PHOTOS;
  if (!bucket) return c.json({ error: "Photos aren't set up yet" }, 503);
  const db = c.get("db");
  const [{ n }] = await db.select({ n: count() }).from(sessionPhotos).where(eq(sessionPhotos.sessionId, session.id));
  if (n >= MAX_NIGHT_PHOTOS) return c.json({ error: `This night is full: it holds ${MAX_NIGHT_PHOTOS} photos` }, 400);

  const tooBig = () => c.json({ error: "That photo is too big. Try a different one." }, 413);
  const unreadable = () => c.json({ error: "That photo couldn't be read. Try a different one." }, 400);
  // The declared size first, so an oversized upload isn't read into memory.
  const declared = Number(c.req.header("content-length") ?? NaN);
  if (!Number.isFinite(declared)) return c.json({ error: "Upload size missing" }, 411);
  if (declared > NIGHT_PHOTO_MAX_BYTES + NIGHT_THUMB_MAX_BYTES + 10_000) return tooBig();
  const form = await c.req.formData().catch(() => null);
  const photo: unknown = form?.get("photo");
  const thumb: unknown = form?.get("thumb");
  if (!(photo instanceof Blob) || !(thumb instanceof Blob)) return unreadable();
  if (photo.size > NIGHT_PHOTO_MAX_BYTES || thumb.size > NIGHT_THUMB_MAX_BYTES) return tooBig();
  const [full, small] = await Promise.all([photo.arrayBuffer(), thumb.arrayBuffer()]);
  if (!isJpeg(new Uint8Array(full)) || !isJpeg(new Uint8Array(small))) return unreadable();

  const id = newId();
  const keys = [nightPhotoKey(session.id, id, "full"), nightPhotoKey(session.id, id, "thumb")];
  const options = { httpMetadata: { contentType: "image/jpeg" } };
  try {
    await Promise.all([bucket.put(keys[0], full, options), bucket.put(keys[1], small, options)]);
    await db.insert(sessionPhotos).values({ id, sessionId: session.id, userId: a.user.id, createdAt: now() });
  } catch (e) {
    // Not listed, so nothing may stay behind in the bucket (the night can be deleted while a photo is on its way).
    await bucket.delete(keys).catch(() => {});
    throw e;
  }
  return c.json({ id });
});

nightPhotoRoutes.get("/sessions/:id/photos/:photoId", async (c) => {
  const a = await access(c, c.req.param("id"));
  if (!a.ok) return c.json({ error: a.error }, a.status);
  const [row] = await c
    .get("db")
    .select({ id: sessionPhotos.id })
    .from(sessionPhotos)
    .where(and(eq(sessionPhotos.id, c.req.param("photoId")), eq(sessionPhotos.sessionId, a.session.id)))
    .limit(1);
  const object = row && (await c.env.PHOTOS?.get(nightPhotoKey(a.session.id, row.id, c.req.query("size") === "thumb" ? "thumb" : "full")));
  if (!object) return c.json({ error: "Not found" }, 404);
  return c.body(object.body, 200, {
    "Content-Type": "image/jpeg",
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
});

// Whoever added it can take it back, and the organizer can take down any of them.
nightPhotoRoutes.delete("/sessions/:id/photos/:photoId", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const db = c.get("db");
  const loaded = await loadSession(db, c.req.param("id"));
  if (!loaded) return c.json({ error: "Session not found" }, 404);
  const [row] = await db
    .select()
    .from(sessionPhotos)
    .where(and(eq(sessionPhotos.id, c.req.param("photoId")), eq(sessionPhotos.sessionId, loaded.session.id)))
    .limit(1);
  if (!row) return c.json({ error: "That photo is already gone" }, 404);
  if (row.userId !== u.id && !(await canManage(db, loaded.session, u))) return c.json({ error: "You can only delete photos you added" }, 403);
  await c.env.PHOTOS?.delete([nightPhotoKey(row.sessionId, row.id, "full"), nightPhotoKey(row.sessionId, row.id, "thumb")]);
  await db.delete(sessionPhotos).where(eq(sessionPhotos.id, row.id));
  return c.json({ ok: true });
});
