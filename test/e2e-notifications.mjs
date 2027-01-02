// The Notifications page and the automatic payment reminder, end to end against a running `wrangler dev`.
// WhatsApp goes to a stand-in for Meta that this script runs, so start the app with:
//   wrangler dev --test-scheduled --var WHATSAPP_TEST_API:http://127.0.0.1:8799 --var WHATSAPP_TOKEN:t --var WHATSAPP_PHONE_NUMBER_ID:1
// Run with: E2E_LOG=<file with its output> node test/e2e-notifications.mjs [screenshot-dir] (between 9 AM and 8 PM Miami time)
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { BASE, browser, ok, run, signIn } from "./helpers/phones.mjs";

const SHOTS = process.argv[2] ?? null;
const shot = async (page, name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true }));
const sql = (q) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "padeltime-db", "--local", "--json", "--command", q], { encoding: "utf8" }))[0].results;
const sent = [];
const meta = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const m = JSON.parse(body);
    sent.push(`${m.template.name} ${m.to}`);
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ messages: [{ id: `wamid.${run}.${sent.length}` }] }));
  });
}).listen(8799, "127.0.0.1");
/** Without an email service the app logs each email instead. */
const mailed = (who, words) => readFileSync(process.env.E2E_LOG, "utf8").split("\n").filter((l) => l.includes(`email to ${who.toLowerCase()}${run}@test.com: `) && l.includes(words)).length;
const settle = () => new Promise((r) => setTimeout(r, 1500));

const admin = await signIn("Avi Admin", `avi${run}@admin.test`);
const people = {};
for (const name of ["Dana", "Noa", "Maya", "Lior"]) people[name] = await signIn(`${name} Levy`, `${name.toLowerCase()}${run}@test.com`);
const { Dana, Noa, Maya, Lior } = people;
const digits = {};
for (const [k, p] of Object.entries(people)) digits[k] = (await p.api("GET", "/me/profile")).body.user.phone.slice(1);
const asked = ["photo", "instagram", "heardFrom", "tennis", "texts"];
for (const p of [admin, ...Object.values(people)]) await p.api("PATCH", "/me/profile", { asked });
// A number is only confirmed by a texted code, which these accounts didn't go through.
sql(`UPDATE user SET phone_verified = 1 WHERE phone LIKE '+1512${run}%'`);
const gotten = (who, template) => sent.filter((s) => s === `${template} ${digits[who]}`).length;

// The page, from the menu.
await Dana.page.goto(`${BASE}/app`);
await Dana.page.getByRole("button", { name: "Menu" }).click();
await Dana.page.getByRole("menuitem", { name: "Edit my details" }).click();
await Dana.page.getByRole("link", { name: /^Notifications/ }).click();
const pick = (name) => Dana.page.getByRole("switch", { name, exact: true });
await pick("Your spot: WhatsApp").waitFor();
const state = async () => Object.fromEntries(await Dana.page.getByRole("switch").evaluateAll((all) => all.map((x) => [x.getAttribute("aria-label"), x.getAttribute("aria-checked") === "true"])));
const start = await state();
ok("WhatsApp and email start on, SMS and game invites off", start["Your spot: WhatsApp"] && start["Payments: Email"] && !start["Your spot: SMS"] && !start["Payments: SMS"] && !start["Game invites: Email"] && start["Game reminders: WhatsApp"], start);
await shot(Dana.page, "notifications");
for (const name of ["Your spot: WhatsApp", "Payments: WhatsApp", "Payments: Email", "Game invites: WhatsApp"]) await pick(name).click();
await settle();
await Dana.page.reload();
await pick("Your spot: WhatsApp").waitFor();
const after = await state();
ok("what was tapped is kept", !after["Your spot: WhatsApp"] && !after["Payments: WhatsApp"] && !after["Payments: Email"] && after["Game invites: WhatsApp"] && after["Your spot: Email"], after);
ok("only real switches", (await Dana.api("PUT", "/me/notifications", { topic: "reminders", way: "email", on: false })).status === 400);

// Two approved: one with WhatsApp off for it.
const made = (await admin.api("POST", "/sessions", { name: "Social Mexicano", format: "mexicano", courts: 2, maxPlayers: 8, priceCents: 3600, priceWomenCents: 800, startsAt: Date.now() + 5 * 86400000, approval: true })).body;
await admin.api("POST", `/sessions/${made.id}/status`, { action: "open" });
const detail = async () => (await admin.api("GET", `/sessions/${made.id}`)).body;
const night = await detail();
ok("2 days by default", night.paymentRemindDays === 2, night.paymentRemindDays);
for (const p of Object.values(people)) await p.api("POST", `/join/${night.inviteCode}`, {});
await admin.api("POST", `/sessions/${made.id}/requests`, { action: "approve", ids: (await detail()).requests.map((r) => r.id) });
await settle();
ok("approved: WhatsApp to who has it on, not to who doesn't", gotten("Noa", "request_approved") === 1 && gotten("Dana", "request_approved") === 0, sent);

ok("approved: email only to who WhatsApp doesn't reach", mailed("Dana", "approved") === 1 && ["Noa", "Maya", "Lior"].every((n) => mailed(n, "approved") === 0));

// The setting, in the game's settings and in its reminders.
await admin.page.goto(`${BASE}/app/reminders`);
const card = admin.page.getByRole("listitem").filter({ hasText: "Payment reminder" }).first();
await card.waitFor();
await shot(admin.page, "reminders-page");
await admin.page.goto(`${BASE}/app/sessions/${made.id}`);
await admin.page.getByRole("button", { name: /settings/i }).first().click();
const dialog = admin.page.getByRole("dialog");
await dialog.getByText(/fine-tune/i).first().click();
const days = dialog.getByLabel("Payment reminder");
await days.scrollIntoViewIfNeeded();
await shot(admin.page, "game-settings");
await days.selectOption("3");
await dialog.getByRole("button", { name: /save/i }).click();
await dialog.waitFor({ state: "detached" });
ok("changed in the game's settings", (await detail()).paymentRemindDays === 3);
await admin.api("PATCH", `/sessions/${made.id}`, { paymentRemindDays: 2 });

// Its time comes: the game is 2 days away. Maya paid, Dana switched these off, Lior only wants email.
await Maya.api("POST", `/sessions/${made.id}/payment`, { sent: true, method: "venmo" });
await Lior.api("PUT", "/me/notifications", { topic: "payments", way: "whatsapp", on: false });
const tick = async () => ((await fetch(`${BASE}/__scheduled?cron=*`)).status, settle());
await tick();
ok("nothing before its time", gotten("Noa", "payment_reminder") === 0, sent);
sql(`UPDATE game_sessions SET starts_at = ${Date.now() + 2 * 86400000 - 600000}, created_at = ${Date.now() - 86400000} WHERE id = '${made.id}'`);
await tick();
await tick();
ok("one WhatsApp, to the one who owes and wants it", gotten("Noa", "payment_reminder") === 1 && ["Dana", "Maya", "Lior"].every((n) => gotten(n, "payment_reminder") === 0), sent);
ok("payment email only to who has WhatsApp off and email on", mailed("Lior", "isn't paid") === 1 && ["Noa", "Dana", "Maya"].every((n) => mailed(n, "isn't paid") === 0));
const summary = (await admin.api("GET", `/sessions/${made.id}/reminders`)).body;
const auto = summary.reminders.filter((r) => r.kind === "payment_reminder");
ok("counted once, with the one by email", auto.length === 1 && auto[0].sent === 2 && auto[0].failed === 0, auto);
ok("the organizer sees who switched it off", JSON.stringify(summary.kinds.find((k) => k.kind === "payment_reminder").off) === '["Dana Levy"]', summary.kinds);
await admin.page.goto(`${BASE}/app/reminders`);
await admin.page.getByText("sent to 2").first().waitFor();

await browser.close();
meta.close();
