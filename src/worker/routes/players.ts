import { Hono } from "hono";
import { pageCodeFrom } from "../../shared/playerPage";
import { isProfileComplete } from "../../shared/profile";
import { loadPlayerPage, pagePathFor } from "../lib/playerPage";
import type { ApiCtx } from "./context";

// Players' profiles (src/shared/playerPage.ts).

export const playerRoutes = new Hono<ApiCtx>();

/** Private to the app: for signed-in players who filled in who they are themselves. Everyone can open their own. */
playerRoutes.get("/players/:slug", async (c) => {
  const u = c.get("user");
  // Said before looking, so a signed-out visitor can't tell a real link from a made-up one.
  if (!u) return c.json({ error: "Sign in to see this profile" }, 401);
  const slug = c.req.param("slug");
  if (!u.isAdmin && !isProfileComplete(u)) {
    const own = await pagePathFor(c.get("db"), u.id);
    if (!own || pageCodeFrom(own) !== pageCodeFrom(slug)) return c.json({ error: "Finish your own profile first to see other players" }, 403);
  }
  const page = await loadPlayerPage(c.get("db"), slug, u);
  if (!page) return c.json({ error: "That player's profile doesn't exist" }, 404);
  return c.json(page, 200, { "cache-control": "no-store" });
});

playerRoutes.get("/me/page", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  return c.json({ path: await pagePathFor(c.get("db"), u.id) }, 200, { "cache-control": "no-store" });
});
