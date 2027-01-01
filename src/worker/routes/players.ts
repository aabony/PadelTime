import { Hono } from "hono";
import { pageCodeFrom } from "../../shared/playerPage";
import { isProfileComplete } from "../../shared/profile";
import { loadPlayerPage, loadPublicPage, pagePathFor } from "../lib/playerPage";
import type { ApiCtx } from "./context";

// Players' profiles (src/shared/playerPage.ts).

export const playerRoutes = new Hono<ApiCtx>();

/** The profile is for signed-in players who filled in who they are themselves; everyone can open their own. Signed out, a link opens the small public version. */
playerRoutes.get("/players/:slug", async (c) => {
  const u = c.get("user");
  const slug = c.req.param("slug");
  if (!u) {
    const open = await loadPublicPage(c.get("db"), slug);
    return open ? c.json(open, 200, { "cache-control": "no-store" }) : c.json({ error: "That player's profile doesn't exist" }, 404);
  }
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
