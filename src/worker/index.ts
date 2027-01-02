import { Hono } from "hono";
import { makeAuth } from "./auth";
import type { Env } from "./env";
import { api } from "./routes";
import { ensureSchema } from "./lib/ensureSchema";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import { ACTIVATE_META, previewFor } from "./lib/preview";
import type { PageMeta } from "./lib/preview";
import { loadPublicPage } from "./lib/playerPage";
import { pageMeta } from "../shared/playerPage";
import type { DB } from "./lib/detail";
import { matchDueNights } from "./lib/teams";
import { sendDueReminders } from "./lib/whatsapp";
import { sendAutoPaymentReminders, sendPlannedReminders } from "./lib/reminders";
import { newAddressFor } from "../shared/oldHost";

const app = new Hono<{ Bindings: Env }>();

// Links shared under the old address open the same page on the new one.
app.use("*", async (c, next) => {
  const to = c.req.method === "GET" || c.req.method === "HEAD" ? newAddressFor(c.req.url, c.env.APP_URL) : null;
  return to ? c.redirect(to, 302) : next();
});

// Additive schema changes that couldn't be applied from the deploy pipeline.
app.use("/api/*", async (c, next) => {
  await ensureSchema(c.env.DB);
  await next();
});

// Better Auth owns /api/auth/* (sign-up, sign-in, session, sign-out, …).
app.on(["GET", "POST"], "/api/auth/*", (c) =>
  makeAuth(c.env, new URL(c.req.url).origin, (p) => c.executionCtx.waitUntil(p)).handler(c.req.raw),
);

app.route("/api", api);

// Shared links get a real preview: the SPA shell with the session's title and
// a live description injected (wrangler routes /join/* here, and old /board/*
// links, which the app sends on to the join page). A player's profile (/p/*) says what its public version does.
const preview = (metaFor: (db: DB, code: string, env: Env) => Promise<PageMeta | null>, fixed: PageMeta | null = null) => async (c: { env: Env; req: { url: string; raw: Request } }) => {
  const url = new URL(c.req.url);
  const shell = await c.env.ASSETS.fetch(new Request(new URL("/", url), { headers: c.req.raw.headers }));
  const code = url.pathname.split("/")[2] ?? "";
  let meta: PageMeta | null = fixed;
  if (code && !meta) {
    try {
      await ensureSchema(c.env.DB);
      meta = await metaFor(drizzle(c.env.DB, { schema }), code, c.env);
    } catch (err) {
      console.error("preview failed:", err);
    }
  }
  if (!meta) return shell;
  const title = `${meta.title} · BH Padel`;
  const set = (attr: string, value: string) => ({
    element(el: Element) {
      el.setAttribute(attr, value);
    },
  });
  const image = meta.image ? url.origin + meta.image : null;
  const rewriter = new HTMLRewriter();
  if (image) rewriter.on('meta[property="og:image"]', set("content", image)).on('meta[name="twitter:image"]', set("content", image));
  return rewriter
    .on("title", {
      element(el) {
        el.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', set("content", meta.description))
    .on('meta[property="og:title"]', set("content", meta.title))
    .on('meta[property="og:description"]', set("content", meta.description))
    .on('meta[property="og:url"]', set("content", url.origin + url.pathname))
    .on('meta[name="twitter:title"]', set("content", meta.title))
    .on('meta[name="twitter:description"]', set("content", meta.description))
    .transform(shell);
};
const nightPreview = preview((db, code, env) => previewFor(db, code, env.TIME_ZONE || undefined));
app.get("/join/*", nightPreview);
app.get("/board/*", nightPreview);
// The same card for everyone.
app.get("/activate", preview(async () => null, ACTIVATE_META));
const playerPreview = preview(async (db, slug) => {
  const page = await loadPublicPage(db, slug);
  return page && pageMeta(page);
});
app.get("/p/*", async (c) => {
  const res = await playerPreview(c);
  const headers = new Headers(res.headers);
  headers.set("x-robots-tag", "noindex");
  return new Response(res.body, { status: res.status, headers });
});

app.notFound((c) =>
  new URL(c.req.url).pathname.startsWith("/api/") ? c.json({ error: "Not found" }, 404) : c.env.ASSETS.fetch(c.req.raw),
);
app.onError((err, c) => {
  console.error("Unhandled error:", err);
  return c.json({ error: "Something went wrong on our side" }, 500);
});

// Pages that aren't handled above fall through to the static assets (the React
// app, with SPA fallback) in notFound — see "assets" in wrangler.jsonc.
export default {
  fetch: app.fetch,
  // Every 15 minutes (wrangler.jsonc "triggers"): partners for whoever is still alone on a team night, and WhatsApp game reminders for nights starting soon.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      (async () => {
        await ensureSchema(env.DB);
        await matchDueNights(env, drizzle(env.DB, { schema })).catch((e) => console.error("Matching partners failed:", e));
        // The organizers' own first: the automatic ones then skip whoever just got one.
        const planned = await sendPlannedReminders(env, drizzle(env.DB, { schema })).catch((e) => (console.error("Planned reminders failed:", e), 0));
        await sendAutoPaymentReminders(env, drizzle(env.DB, { schema })).catch((e) => console.error("Payment reminders failed:", e));
        const sent = planned + (await sendDueReminders(env, drizzle(env.DB, { schema })));
        if (sent > 0) console.log(`WhatsApp: sent ${sent} game reminder(s)`);
      })().catch((e) => console.error("WhatsApp reminder check failed:", e)),
    );
  },
} satisfies ExportedHandler<Env>;
