import { Hono } from "hono";
import { loadPlayerPage, pagePathFor, replacePageCode } from "../lib/playerPage";
import type { ApiCtx } from "./context";

// Players' own pages (src/shared/playerPage.ts).

export const playerRoutes = new Hono<ApiCtx>();

/** Opens without signing in: loadPlayerPage decides what each viewer gets. */
playerRoutes.get("/players/:slug", async (c) => {
  const page = await loadPlayerPage(c.get("db"), c.req.param("slug"), c.get("user"));
  if (!page) return c.json({ error: "That player page doesn't exist" }, 404);
  return c.json(page, 200, { "cache-control": "no-store" });
});

playerRoutes.get("/me/page", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  return c.json({ path: await pagePathFor(c.get("db"), u.id) }, 200, { "cache-control": "no-store" });
});

/** A new link for my page. The one I shared before stops working. */
playerRoutes.post("/me/page/new-link", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  return c.json({ path: await replacePageCode(c.get("db"), u.id) });
});
