// Texts about new games, end to end against a running `wrangler dev` on :8787 whose .dev.vars has
// made-up TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN=testtoken and TWILIO_MESSAGING_SERVICE_SID, on a machine
// that can't reach Twilio, so no text ever goes out. Only works between 8 AM and 8 PM Miami time.
// Run with: node test/e2e-announce.mjs [screenshot-dir]
import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import { BASE, browser, newPhone, ok, run, signIn } from "./helpers/phones.mjs";

const SHOTS = process.argv[2] ?? null;
const shot = async (page, name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "padeltime-db", "--local", "--json", "--command", q], { encoding: "utf8" }))[0].results;

const admin = await signIn("Avi Admin", `avi${run}@admin.test`);
const dana = await signIn("Dana Levy", `dana${run}@test.com`);
const noa = await signIn("Noa Cohen", `noa${run}@test.com`);
// Runs on one local database share it: only this run's people want texts.
sql("UPDATE user SET game_texts = NULL, game_whatsapp = NULL, game_email = NULL");
const ids = {};
for (const [k, p] of Object.entries({ admin, dana, noa })) ids[k] = (await p.api("GET", "/me")).body.user.id;
// A number is only confirmed by a texted code, which these accounts didn't go through.
sql(`UPDATE user SET phone_verified = 1 WHERE id IN ('${ids.admin}','${ids.dana}','${ids.noa}')`);
await admin.api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis", "texts"] });

// Signed out, /texts shows the whole agreement with the switch off.
const guest = await newPhone();
await guest.page.goto(`${BASE}/texts`);
await guest.page.getByText("Reply STOP to stop, HELP for help").waitFor();
ok("off for a visitor", (await guest.page.getByRole("switch", { checked: false }).count()) === 4);
await shot(guest.page, "1-texts-page");

// Asked once on the home screen; skipping isn't a yes.
await noa.api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis"] });
await noa.page.goto(`${BASE}/app`);
await noa.page.getByTestId("activate-texts").waitFor();
await shot(noa.page, "2-asked");
await noa.page.getByRole("button", { name: "Skip this" }).click();
await noa.page.getByTestId("activate-texts").waitFor({ state: "detached" });
ok("skipping isn't a yes", (await noa.api("GET", "/me/profile")).body.user.gameTexts === null);

await dana.page.goto(`${BASE}/texts`);
const pick = (page, name) => page.getByRole("switch", { name, exact: true });
await pick(dana.page, "WhatsApp").click();
await dana.page.getByText("You're on the list").waitFor();
ok("WhatsApp alone isn't a yes to texts", (await dana.api("GET", "/me/profile")).body.user.gameTexts === false);
await pick(dana.page, "SMS").click();
await dana.page.getByText("text START").waitFor();
await shot(dana.page, "3-on");
const [row] = sql(`SELECT game_texts, game_texts_at FROM user WHERE id = '${ids.dana}'`);
ok("yes is kept with its time", row.game_texts === 1 && Date.now() - row.game_texts_at < 60000, row);

const { body: night } = await admin.api("POST", "/sessions", { name: "Social Mexicano", venue: "Padel X", format: "mexicano", courts: 2, maxPlayers: 8, startsAt: Date.now() + 7 * 86400000 });
const path = `/sessions/${night.id}/announce`;
ok("not before sign-up is open", (await admin.api("POST", path, { count: 1 })).status === 400);
await admin.api("POST", `/sessions/${night.id}/status`, { action: "open" });
ok("players can't", (await dana.api("GET", path)).status === 403 && (await dana.api("POST", path, { count: 1 })).status === 403);
const before = (await admin.api("GET", path)).body;
ok("counts only who said yes", before.count === 1 && before.wants.gameTexts === 1 && before.wants.gameWhatsapp === 1 && before.wants.gameEmail === 0 && before.blocked === null, before);
// Someone waiting for the organizer's yes knows about the game already.
sql(`UPDATE user SET game_texts = 1 WHERE id = '${ids.noa}'`);
ok("a new yes is offered", (await admin.api("GET", path)).body.count === 2);
sql(`INSERT INTO join_requests (id, session_id, user_id, status, created_at) VALUES ('jr-${run}', '${night.id}', '${ids.noa}', 'pending', 1)`);
ok("but not one who asked to join", (await admin.api("GET", path)).body.count === 1);
sql(`UPDATE user SET game_texts = NULL WHERE id = '${ids.noa}'`);
ok("refuses a stale count", (await admin.api("POST", path, { count: 2 })).status === 409);
await admin.page.goto(`${BASE}/app/sessions/${night.id}`);
const button = admin.page.getByRole("button", { name: "Text 1 player" });
await button.scrollIntoViewIfNeeded();
await shot(admin.page, "4-announce");
await button.click();
await admin.page.getByRole("button", { name: "Send the text" }).waitFor();
if (SHOTS) await admin.page.screenshot({ path: `${SHOTS}/5-confirm.png` });
await admin.page.getByRole("button", { name: "Send the text" }).click();
await admin.page.getByText("1 didn't go through").waitFor({ timeout: 20000 });
const lost = (await admin.api("GET", path)).body;
ok("no answer from Twilio: not offered again", lost.unsure === 1 && lost.count === 0 && lost.sent === 0, lost);
sql(`UPDATE text_messages SET status = 'failed', error = '30034: unregistered' WHERE session_id = '${night.id}'`);
await admin.page.reload();
await admin.page.getByText("30034").waitFor();
const after = (await admin.api("GET", path)).body;
ok("a refused text shows why, and can be tried again", after.failed.length === 1 && after.failed[0].name === "Dana Levy" && after.count === 1, after);
await shot(admin.page, "6-failed");

// About her own spot and payment: only once she says yes to those, and the announcement doesn't count them.
const own = (await admin.api("POST", "/sessions", { name: "Own night", format: "mexicano", courts: 2, maxPlayers: 8, startsAt: Date.now() + 7 * 86400000, approval: true, priceCents: 3600, priceWomenCents: 800 })).body;
await admin.api("POST", `/sessions/${own.id}/status`, { action: "open" });
await dana.api("PUT", "/me/notifications", { topic: "status", way: "sms", on: true });
for (const p of [dana, noa]) await p.api("POST", `/join/${(await admin.api("GET", `/sessions/${own.id}`)).body.inviteCode}`, {});
await admin.api("POST", `/sessions/${own.id}/requests`, { action: "approve", ids: (await admin.api("GET", `/sessions/${own.id}`)).body.requests.map((r) => r.id) });
await admin.page.waitForTimeout(2500);
const texts = () => sql(`SELECT id, user_id FROM text_messages WHERE session_id = '${own.id}'`);
ok("approved by SMS, to the one who wants it", texts().length === 1 && texts()[0].user_id === ids.dana && texts()[0].id.startsWith("approved:"), texts());
await dana.api("PUT", "/me/notifications", { topic: "payments", way: "sms", on: true });
const owe = (await admin.api("GET", `/sessions/${own.id}/reminders`)).body.kinds.find((k) => k.kind === "payment_reminder").people;
ok("both can be reminded to pay", owe.length === 2, owe);
const announced = (await admin.api("GET", `/sessions/${own.id}/announce`)).body;
ok("the announcement doesn't count them", announced.sent === 0 && announced.failed.length === 0, announced);

// Twilio's updates. The message as if it had gone out.
const id = `new_game:${night.id}:${ids.dana}`;
const twilio = async (fields, token = "testtoken") => {
  const query = `/api/texts/status?m=${encodeURIComponent(id)}`;
  const signed = `https://bhpadel.app${query}` + Object.keys(fields).sort().map((k) => k + fields[k]).join("");
  return (await guest.ctx.request.post(BASE + query, { form: fields, headers: { "x-twilio-signature": createHmac("sha1", token).update(signed).digest("base64") } })).status();
};
sql(`UPDATE text_messages SET status = 'sent', sid = 'SM1', error = NULL WHERE id = '${id}'`);
ok("an unsigned update is refused", (await twilio({ MessageSid: "SM1", MessageStatus: "delivered" }, "wrong")) === 403);
ok("a signed one counts", (await twilio({ MessageSid: "SM1", MessageStatus: "delivered" })) === 204 && (await admin.api("GET", path)).body.delivered === 1);
ok("nobody is texted twice", (await admin.api("GET", path)).body.count === 0);
await admin.page.reload();
await admin.page.getByText("Everyone who picked SMS is already").waitFor();
await shot(admin.page, "7-delivered");
if (SHOTS) {
  await admin.page.setViewportSize({ width: 1280, height: 900 });
  await shot(admin.page, "8-computer");
}
sql(`UPDATE text_messages SET status = 'sent' WHERE id = '${id}'`);
await twilio({ MessageSid: "SM1", MessageStatus: "failed", ErrorCode: "21610" });
ok("STOP turns SMS off and leaves WhatsApp on", (await dana.api("GET", "/me/profile")).body.user.gameWhatsapp === true);
ok("STOP turns their switch off", (await dana.api("GET", "/me/profile")).body.user.gameTexts === false);
const mine = (await dana.api("GET", "/me/profile")).body.user.notify;
ok("STOP stops the ones about her games too", mine.status_sms === false && mine.payments_sms === false, mine);
// The admin sees who likes what, and the main switch turns everything off.
await admin.page.goto(`${BASE}/app/members`);
await admin.page.getByRole("button", { name: /^WhatsApp 1$/ }).click();
ok("Members can show only who picked WhatsApp", (await admin.page.getByTestId("members").locator("> li").count()) === 1);
await admin.page.setViewportSize({ width: 390, height: 844 });
if (SHOTS) await admin.page.screenshot({ path: `${SHOTS}/9-members.png` });
await dana.page.reload();
await pick(dana.page, "Notify me about new games").click();
await dana.page.waitForTimeout(700);
const off = (await dana.api("GET", "/me/profile")).body.user;
ok("the main switch turns all of it off", !off.gameWhatsapp && !off.gameTexts && !off.gameEmail, off);
await browser.close();
