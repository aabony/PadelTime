import { Hono } from "hono";
import { applyStatuses, numberName, registerNumber, registerWithNewPin, statusUpdates, validSignature } from "../lib/whatsapp";
import type { ApiCtx } from "./context";

export const whatsappRoutes = new Hono<ApiCtx>();

// ---------------------------------------------------------------------------
// Meta's webhook: https://<app>/api/whatsapp/webhook, "messages" field.

// "Verify and save" in Meta's dashboard: echo the challenge when the verify token matches.
whatsappRoutes.get("/whatsapp/webhook", (c) => {
  const mode = c.req.query("hub.mode");
  const token = c.req.query("hub.verify_token");
  const challenge = c.req.query("hub.challenge") ?? "";
  const expected = c.env.WHATSAPP_VERIFY_TOKEN;
  if (mode === "subscribe" && expected && token === expected) return c.text(challenge, 200);
  return c.text("Forbidden", 403);
});

// Delivery receipts (sent / delivered / read / failed). Signed with the app secret.
whatsappRoutes.post("/whatsapp/webhook", async (c) => {
  const raw = await c.req.text();
  const secret = c.env.WHATSAPP_APP_SECRET;
  if (!secret || !(await validSignature(secret, raw, c.req.header("x-hub-signature-256")))) {
    return c.text("Bad signature", 401);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return c.text("ok", 200);
  }
  try {
    await applyStatuses(c.get("db"), statusUpdates(payload));
  } catch (e) {
    // Answer 200 anyway: Meta retries failures for days, and a receipt isn't worth that.
    console.error("WhatsApp webhook failed:", e);
  }
  return c.text("ok", 200);
});

// Admins: the name WhatsApp shows. An approved new name only shows after the number is registered again.
whatsappRoutes.get("/whatsapp/name", async (c) => {
  if (!c.get("user")?.isAdmin) return c.json({ error: "Admins only" }, 403);
  return c.json({ name: await numberName(c.env), wanted: "BH Padel" });
});

// Admins: switch the business number on for sending (fixes 133010 "Account not registered").
whatsappRoutes.post("/whatsapp/register", async (c) => {
  const u = c.get("user");
  if (!u) return c.json({ error: "Sign in required" }, 401);
  if (!u.isAdmin) return c.json({ error: "Admins only" }, 403);
  const body = (await c.req.json().catch(() => ({}))) as { pin?: unknown; newPin?: unknown };
  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  const r = await (body.newPin === true ? registerWithNewPin : registerNumber)(c.env, pin);
  if (!r.ok) return c.json({ error: `Meta said ${r.error}` }, 400);
  return c.json({ ok: true });
});
