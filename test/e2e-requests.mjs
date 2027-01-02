// Asking to join a night with approval on, end to end against a running `wrangler dev`.
// Run with: node test/e2e-requests.mjs [screenshot-dir]
// WhatsApp goes to a stand-in for Meta that this script runs, so start the app with:
//   wrangler dev --var WHATSAPP_TEST_API:http://127.0.0.1:8799 --var WHATSAPP_TOKEN:t --var WHATSAPP_PHONE_NUMBER_ID:1
import { createServer } from "node:http";
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
const SHOTS = process.argv[2] ?? null;
const run = `${Date.now()}`.slice(-6);
const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${JSON.stringify(got)}`}`);
  if (!pass) process.exitCode = 1;
};
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: "America/New_York" };
// Meta: request_approved isn't approved yet, everything else goes through.
const sent = [];
const meta = createServer((req, res) => {
  let body = "";
  req.on("data", (d) => (body += d)).on("end", () => {
    const m = JSON.parse(body);
    const template = m.template.name;
    const good = template !== "request_approved";
    if (good) sent.push({ to: m.to, template, values: m.template.components[0].parameters.map((p) => p.text) });
    res.writeHead(good ? 200 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(good ? { messages: [{ id: `wamid.${sent.length}` }] } : { error: { code: 132001, message: "Template name does not exist" } }));
  });
}).listen(8799, "127.0.0.1");
const message = async (v, template) => {
  for (let i = 0; i < 40; i++) {
    const m = sent.findLast((x) => x.template === template && x.to === v.details.phone.slice(1));
    if (m) return { ...m, values: m.values.map((x) => x.replace(/^https?:\/\/[^/]+/, BASE)) };
    await new Promise((r) => setTimeout(r, 100));
  }
  ok(`${v.name} is sent ${template}`, false, sent);
};
let n = 0;
async function visitor(name, { admin = false, profile = true, gender = "woman", level = 3 } = {}) {
  const ctx = await browser.newContext(phone);
  if (!process.env.E2E_FONTS) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const email = `r${n}${run}@${admin ? "admin.test" : "test.com"}`;
  const post = (path, data) => ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
  await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { value } = await (await ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
  await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
  const [firstName, lastName] = name.split(" ");
  const details = { firstName, lastName, phone: `+1305${run}${n++}`, dob: "1990-05-04", gender, level };
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  if (profile) await api("PUT", "/me/profile", details);
  const page = await ctx.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { name, api, page, details };
}
const shot = async (page, name, fullPage = false) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

process.on("uncaughtException", async (e) => {
  console.log(e.message);
  for (const [i, ctx] of browser.contexts().entries()) for (const p of ctx.pages()) if (SHOTS && p.url() !== "about:blank") await p.screenshot({ path: `${SHOTS}/fail-${i}.png` });
  process.exit(1);
});

const org = await visitor("Alex Host", { admin: true, gender: "man" });
const noa = await visitor("Noa Levin");
const dan = await visitor("Dan Mizrahi", { gender: "man", level: 4 });
const maya = await visitor("Maya Stern", { level: 2 });
const eli = await visitor("Eli Roth", { gender: "man", level: 1 });
const una = await visitor("Una Katz", { profile: false });

await org.api("PUT", "/me/payout", { venmo: "alex-host", zelleEmail: "alex@example.com", zelleName: "Alex Host" });
const { body: made } = await org.api("POST", "/sessions", { name: "Thursday Padel", venue: "Ultra Padel", startsAt: Date.now() + 6 * 86400e3, durationMin: 120, courts: 1, maxPlayers: 4, pointsPerMatch: 24, format: "americano", priceCents: 3600, priceWomenCents: 800, approval: true });
const path = `/sessions/${made.id}`;
await org.api("POST", `${path}/status`, { action: "open" });
// "Confirm WhatsApp" is off until the organizer turns it on, next to the invite link
await org.page.goto(`${BASE}/app/sessions/${made.id}`);
const confirmBox = org.page.getByRole("checkbox", { name: /Confirm WhatsApp/ });
await confirmBox.waitFor();
ok("Confirm WhatsApp starts off", !(await confirmBox.isChecked()));
const ivy = await visitor("Ivy Peretz");
const { inviteCode: early } = (await org.api("GET", path)).body;
await ivy.api("POST", `/join/${early}`, {});
await new Promise((r) => setTimeout(r, 1000));
ok("off: no WhatsApp link goes out", sent.length === 0 && (await ivy.api("GET", `/join/${early}`)).body.myWhatsapp === null, sent);
await org.api("POST", `${path}/requests`, { action: "remove", ids: (await org.api("GET", path)).body.requests.map((x) => x.id) });
await confirmBox.click();
await org.page.waitForResponse((x) => x.request().method() === "GET" && x.url().includes(path));
ok("on with one tap", (await org.api("GET", path)).body.whatsappCheck === true);
await confirmBox.scrollIntoViewIfNeeded();
await shot(org.page, "0-toggle");
const detail = async () => (await org.api("GET", path)).body;
const code = (await detail()).inviteCode;
const info = async (v) => (await v.api("GET", `/join/${code}`)).body;
const idOf = async (v) => (await detail()).requests.find((r) => r.name === v.name)?.id;
const answer = async (action, ...who) => org.api("POST", `${path}/requests`, { action, ids: await Promise.all(who.map(idOf)) });

// Asking, on screen
await noa.page.goto(`${BASE}/join/${code}`);
await noa.page.getByRole("button", { name: "Ask to join" }).waitFor();
await shot(noa.page, "1-ask", true);
await noa.page.getByRole("button", { name: "Ask to join" }).click();
await noa.page.getByText("One more step").waitFor();
await noa.page.getByText("Check your WhatsApp").waitFor();
await shot(noa.page, "2-sent", true);
ok("one link a minute", (await noa.api("POST", `/join/${code}/whatsapp/send`, {})).status === 400);
ok("asking leaves the roster empty", (await detail()).players.length === 0);
ok("nothing to pay before approval", (await info(noa)).myPaymentStatus === null);
ok("the night's page stays closed while waiting", (await noa.api("GET", path)).status === 403);

// The profile comes first
ok("no request without a finished profile", (await una.api("POST", `/join/${code}`, {})).status === 400);
await una.page.goto(`${BASE}/join/${code}`);
await una.page.getByRole("button", { name: "Finish your profile to ask" }).waitFor();
await una.page.getByRole("button", { name: "Finish your profile to ask" }).click();
await una.page.waitForURL(/\/profile/);
await una.api("PUT", "/me/profile", una.details);
await una.page.goto(`${BASE}/join/${code}`);
await una.page.getByText(/Request sent|One more step/).first().waitFor();
ok("coming back with the profile done sends the request by itself", !!(await idOf(una)));

for (const v of [dan, maya, eli]) ok(`${v.name} asks`, (await v.api("POST", `/join/${code}`, {})).body.status === "requested");
ok("asking twice is one request", (await dan.api("POST", `/join/${code}`, {})).body.status === "requested" && (await detail()).requests.length === 5);
ok("only the organizer answers", (await noa.api("POST", `${path}/requests`, { action: "approve", ids: [await idOf(noa)] })).status === 403);
ok("home counts them", (await org.api("GET", "/me")).body.sessions.find((s) => s.id === made.id).pendingRequests === 5);
ok("players don't see the count", (await noa.api("GET", "/me")).body.sessions.every((s) => s.pendingRequests === 0));
// The link in the WhatsApp message, on a phone where she's signed in
const noaLink = (await message(noa, "request_confirm")).values[3];
ok("the message says who, which night and when", /^Noa\|Thursday Padel\|\w+ \w+ \d+ at /.test((await message(noa, "request_confirm")).values.join("|")), sent[0]);
ok("the link is the night's own", noaLink.includes(`/join/${code}?wa=`), noaLink);
await fetch(noaLink);
ok("a link preview doesn't confirm", (await info(noa)).myWhatsapp === "sent");
await noa.page.goto(noaLink);
await noa.page.getByText("WhatsApp confirmed").waitFor();
await shot(noa.page, "2b-confirmed", true);
ok("the link leaves the address", !noa.page.url().includes("wa="), noa.page.url());
// Dan opens his where he isn't signed in
const stranger = await (await browser.newContext(phone)).newPage();
await stranger.goto((await message(dan, "request_confirm")).values[3]);
await stranger.getByText("WhatsApp confirmed").waitFor();
await shot(stranger, "2c-signed-out");
ok("confirmed without signing in", (await info(dan)).myWhatsapp === "confirmed");
ok("a made-up link confirms nobody", (await eli.api("POST", `/join/${code}/whatsapp`, { id: "nope" })).status === 404 && (await info(eli)).myWhatsapp === "sent");
// A new number has to be confirmed again
await maya.api("PUT", "/me/profile", { ...maya.details, phone: `+1786${run}0` });
ok("a changed number is asked about again", (await info(maya)).myWhatsapp === "changed", await info(maya));
await org.page.goto(`${BASE}/app`);
await org.page.getByText("5 requests to join").first().waitFor();
// The "activate your profile" steps open on top of home for a new account: not what this picture is about.
await org.page.evaluate(() => document.querySelectorAll('[role="dialog"]').forEach((x) => x.parentElement.remove()));
await shot(org.page, "3-home");

// The organizer's list
await org.page.goto(`${BASE}/app/sessions/${made.id}`);
await org.page.getByRole("button", { name: /^Pending 5/ }).waitFor();
await org.page.getByRole("heading", { name: "Players", exact: true }).evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 110));
await shot(org.page, "4-pending");
await org.page.getByRole("button", { name: "Pending: change Dan Mizrahi" }).click();
await org.page.getByRole("dialog").waitFor();
await shot(org.page, "5-status");
await org.page.getByRole("dialog").getByRole("button", { name: "Waitlist" }).click();
await org.page.getByRole("button", { name: /^Waitlist 1/ }).waitFor();
ok("waitlisted by choice, with room to spare", (await info(dan)).myStatus === "waitlist");

// Approved while the page is open: straight on to paying
await org.page.getByRole("button", { name: "Approve Noa Levin" }).click();
await noa.page.getByRole("heading", { name: /^You're Approved$/ }).waitFor({ timeout: 15000 });
ok("who's playing is blurred until she pays, with nothing real behind it", (await noa.page.getByTestId("hidden-board").isVisible()) && !(await noa.page.locator("body").innerText()).includes("Noa L.") && (await info(noa)).crowd === null);
ok("her entry fee is named", await noa.page.getByText("Ladies' Entry Fee").isVisible());
await noa.page.reload();
await noa.page.getByRole("heading", { name: /^You're Approved$/ }).waitFor();
await shot(noa.page, "6-approved", true);
await noa.page.getByRole("button", { name: "Pay $8" }).click();
await noa.page.waitForURL(/\/app\/sessions\//);
await noa.page.getByText("Payment Details").waitFor();
await shot(noa.page, "6b-pay-venmo", true);
await noa.page.getByRole("button", { name: "Zelle" }).click();
await noa.page.getByRole("link", { name: "Pay Zelle here" }).waitFor();
ok("the pay button comes after the memo", await noa.page.getByRole("link", { name: "Pay Zelle here" }).evaluate((a) => !!([...document.querySelectorAll("button")].find((b) => b.ariaLabel === "Copy the memo").compareDocumentPosition(a) & 4)));
await shot(noa.page, "6c-pay-zelle", true);
const calendar = noa.page.getByRole("link", { name: "Add to my calendar" });
ok("approved and owes her price", (await info(noa)).myPaymentStatus === "unpaid" && (await info(noa)).myPriceCents === 800);
ok("no calendar before paying", (await calendar.count()) === 0);
await noa.page.getByRole("button", { name: /Confirm Payment/ }).click();
await calendar.waitFor();
await shot(noa.page, "6d-paid");
ok("the calendar file opens", (await noa.page.request.get(`${BASE}/api/join/${code}/calendar.ics`)).ok());
ok("told on WhatsApp, with the message that's already approved", (await message(noa, "waitlist_spot_open"))?.values[3].endsWith(`/join/${code}`));

// Declined
await answer("decline", una);
await una.page.goto(`${BASE}/join/${code}`);
await una.page.getByText("Not this time").waitFor();
await shot(una.page, "7-declined", true);
ok("a no stays a no", (await una.api("POST", `/join/${code}`, {})).status === 403);

// Took it back, then asked again
await eli.api("DELETE", `/join/${code}/request`);
ok("taken back: can't go", (await detail()).requests.find((r) => r.name === eli.name).status === "cant_go");
await eli.api("POST", `/join/${code}`, {});

// Someone leaving lets one person in, in line order
await answer("approve", maya);
await answer("waitlist", eli);
await maya.api("POST", `${path}/leave`, {});
ok("one leaves, one comes in", (await info(dan)).myStatus === "confirmed" && (await info(eli)).myStatus === "waitlist", [await info(dan), await info(eli)].map((i) => i.myStatus));

// Full: approval means the waitlist
for (const guestName of ["Guest A", "Guest B"]) await org.api("POST", `${path}/players`, { guestName });
ok("she left, so she asks again", (await maya.api("POST", `/join/${code}`, {})).body.status === "requested");
const full = await answer("approve", maya);
ok("approved on a full night goes on the waitlist", full.body.waitlisted === 1 && (await info(maya)).myStatus === "waitlist", full);
await org.page.reload();
await org.page.getByRole("button", { name: /^Approved 4/ }).waitFor();
await org.page.getByRole("heading", { name: "Players", exact: true }).evaluate((h) => window.scrollTo(0, h.getBoundingClientRect().top + scrollY - 110));
await shot(org.page, "8-approved");

// Changing your mind about someone who's in
const danRow = (await detail()).players.find((p) => p.name === dan.name);
await org.api("PATCH", `${path}/players/${danRow.id}`, { action: "decline" });
ok("declined from the roster", (await info(dan)).myRequest === "declined" && (await info(dan)).myStatus === null);
ok("the next in line got the place", (await info(eli)).myStatus === "confirmed", await info(eli));

// The link in the message
await noa.page.goto(`${BASE}/join/${code}`);
await noa.page.getByRole("heading", { name: /^You're in/ }).waitFor();
ok("once she's paid, the message's link says she's in", await calendar.isVisible());

// Approval off: the link works as it always did. Making a night has it on.
await org.api("PATCH", path, { approval: false });
const zoe = await visitor("Zoe Adler");
ok("approval off: straight in or on the waitlist", ["confirmed", "waitlist"].includes((await zoe.api("POST", `/join/${code}`, {})).body.status));
await org.page.goto(`${BASE}/app?new=1`);
const box = org.page.getByRole("checkbox", { name: /Approve players first/ });
await box.waitFor();
ok("a new night starts with approval on", await box.isChecked());
await box.scrollIntoViewIfNeeded();
await shot(org.page, "9-new");

// While the game is on
await org.api("PATCH", path, { approval: true, maxPlayers: 8 });
await org.api("POST", `${path}/status`, { action: "start" });
const late = await visitor("Lior Gal", { gender: "man" });
ok("a late arrival asks too", (await late.api("POST", `/join/${code}`, { here: true })).body.status === "requested");
await org.page.goto(`${BASE}/app/sessions/${made.id}`);
await org.page.getByText("Asking to join").waitFor();
await org.page.getByRole("button", { name: "Approve Lior Gal" }).click();
await org.page.getByText("Asking to join").waitFor({ state: "detached" });
ok("approved into the live game", (await info(late)).myStatus === "checked_in");

await browser.close();
meta.close();
