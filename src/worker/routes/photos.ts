import { eq } from "drizzle-orm";
import { Hono } from "hono";
import type { Context } from "hono";
import { PHOTO_MAX_BYTES, isJpeg, photoPath } from "../../shared/photo";
import { user } from "../db/schema";
import { newId, now } from "../lib/util";
import type { ApiCtx } from "./context";

export const photoRoutes = new Hono<ApiCtx>();

const UNREADABLE = "That photo couldn't be read. Try a different one.";

// Upload or replace my photo: the body is the cropped JPEG itself.
photoRoutes.put("/me/photo", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  const tooBig = () => c.json({ error: "That photo is too big. Try a different one." }, 413);
  // The declared size first, so an oversized upload isn't read into memory.
  if (Number(c.req.header("content-length") ?? 0) > PHOTO_MAX_BYTES) return tooBig();
  const data = await c.req.arrayBuffer();
  if (data.byteLength > PHOTO_MAX_BYTES) return tooBig();
  if (!isJpeg(new Uint8Array(data))) return c.json({ error: UNREADABLE }, 400);

  // A new id every time: browsers keep a photo for good, so a new photo needs a new address.
  const id = newId();
  const photo = photoPath(id);
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM user_photos WHERE user_id = ?").bind(u.id),
    c.env.DB.prepare("INSERT INTO user_photos (id, user_id, data, created_at) VALUES (?, ?, ?, ?)").bind(id, u.id, data, now()),
    c.env.DB.prepare("UPDATE user SET image = ? WHERE id = ?").bind(photo, u.id),
  ]);
  return c.json({ photo });
});

async function removePhoto(c: Context<ApiCtx>, userId: string) {
  await c.env.DB.batch([
    c.env.DB.prepare("DELETE FROM user_photos WHERE user_id = ?").bind(userId),
    c.env.DB.prepare("UPDATE user SET image = NULL WHERE id = ?").bind(userId),
  ]);
  return c.json({ ok: true });
}

photoRoutes.delete("/me/photo", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  return removePhoto(c, u.id);
});

// An admin can take down anyone's photo (they can't set one for them).
photoRoutes.delete("/admin/members/:id/photo", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const [target] = await c.get("db").select({ id: user.id }).from(user).where(eq(user.id, c.req.param("id"))).limit(1);
  if (!target) return c.json({ error: "That member no longer exists" }, 404);
  return removePhoto(c, target.id);
});

// Photos are for people with an account, not the open web.
photoRoutes.get("/photos/:id", async (c) => {
  if (!c.get("user")) return c.json({ error: "Sign in required" }, 401);
  const row = await c.env.DB.prepare("SELECT data FROM user_photos WHERE id = ?").bind(c.req.param("id")).first<{ data: number[] }>();
  if (!row) return c.json({ error: "Not found" }, 404);
  return c.body(new Uint8Array(row.data), 200, {
    "Content-Type": "image/jpeg",
    "Cache-Control": "private, max-age=31536000, immutable",
    "X-Content-Type-Options": "nosniff",
  });
});
