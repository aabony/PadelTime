import { Hono } from "hono";
import type { Context } from "hono";
import type { AnnounceResult, AnnounceSummary, NotifyKey } from "../../shared/gameTexts";
import { splitPhone } from "../../shared/phone";
import { loadSession, type SessionRow } from "../lib/detail";
import { announce, announceBlocked, announcementFor, announcementText, appUrlOf, applyTextStatus, sendText, TEXT_BATCH, textsConfig, validTwilioSignature } from "../lib/gameTexts";
import { now } from "../lib/util";
import { timeZoneOf } from "../lib/whatsapp";
import type { ApiCtx, AuthedUser } from "./context";

export const gameTextRoutes = new Hono<ApiCtx>();

/** Admins only: it reaches every player in the app, not just one organizer's. */
async function managed(c: Context<ApiCtx>): Promise<{ u: AuthedUser; night: SessionRow } | Response> {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const loaded = await loadSession(c.get("db"), c.req.param("id") ?? "");
  return loaded ? { u, night: loaded.session } : c.json({ error: "Session not found" }, 404);
}

gameTextRoutes.get("/sessions/:id/announce", async (c) => {
  const m = await managed(c);
  if (m instanceof Response) return m;
  const { people, log, targets } = await announcementFor(c.get("db"), m.night.id);
  const names = new Map(people.map((p) => [p.id, p.name]));
  const count = (status: string) => log.filter((x) => x.status === status).length;
  const wants = (key: NotifyKey) => people.filter((p) => p[key]).length;
  const unsure = log.filter((x) => x.status === "queued" && x.error).length;
  const summary: AnnounceSummary = {
    configured: textsConfig(c.env) !== null,
    blocked: announceBlocked(m.night, now(), timeZoneOf(c.env)),
    text: announcementText(c.env, m.night),
    count: targets.length,
    wants: { gameWhatsapp: wants("gameWhatsapp"), gameTexts: wants("gameTexts"), gameEmail: wants("gameEmail") },
    members: people.length,
    sent: log.length - count("failed") - unsure,
    unsure,
    delivered: count("delivered"),
    failed: log.filter((x) => x.status === "failed").map((x) => ({ name: names.get(x.userId) ?? x.phone, error: x.error ?? "" })),
  };
  return c.json(summary);
});

gameTextRoutes.post("/sessions/:id/announce", async (c) => {
  const m = await managed(c);
  if (m instanceof Response) return m;
  const { u, night } = m;
  const config = textsConfig(c.env);
  if (!config) return c.json({ error: "Texts aren't switched on yet" }, 400);
  const blocked = announceBlocked(night, now(), timeZoneOf(c.env));
  if (blocked) return c.json({ error: blocked }, 400);
  const body = (await c.req.json().catch(() => ({}))) as { test?: unknown; count?: unknown; more?: unknown };
  if (body.test === true) {
    // To the admin's own phone, and not in the log: it isn't their announcement.
    if (!u.phone || splitPhone(u.phone).code !== "1") return c.json({ error: "Add a US phone number to your profile first" }, 400);
    const r = await sendText(config, u.phone, announcementText(c.env, night), null);
    return r.ok ? c.json({ sent: 1, failed: 0, left: 0 } satisfies AnnounceResult) : c.json({ error: `Twilio said ${r.error}` }, 400);
  }
  // `more` carries on after a batch, without going back to the ones that just failed.
  const { targets } = await announcementFor(c.get("db"), night.id, body.more === true);
  // Texts can't be taken back: only send to the number of people the admin was shown.
  if (body.count !== targets.length) return c.json({ error: "The list has changed. Check it and send again." }, 409);
  const result = await announce(c.env, c.get("db"), night, targets.slice(0, TEXT_BATCH));
  return c.json({ ...result, left: Math.max(0, targets.length - TEXT_BATCH) } satisfies AnnounceResult);
});

// Twilio's delivery updates, one text at a time (the StatusCallback address in lib/gameTexts.ts).
gameTextRoutes.post("/texts/status", async (c) => {
  const config = textsConfig(c.env);
  const form = Object.fromEntries(new URLSearchParams(await c.req.text()));
  const url = `${appUrlOf(c.env)}/api/texts/status${new URL(c.req.url).search}`;
  if (!config || !(await validTwilioSignature(config.authToken, url, form, c.req.header("x-twilio-signature")))) return c.text("Bad signature", 403);
  await applyTextStatus(c.get("db"), c.req.query("m") ?? "", form);
  return c.body(null, 204);
});
