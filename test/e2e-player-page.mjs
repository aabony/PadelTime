// Players' own pages, end to end against a running `wrangler dev` on :8787:
// what each kind of visitor gets, and the screens on a phone.
// Run with: node test/e2e-player-page.mjs [screenshot-dir]
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
const SHOTS = process.argv[2] ?? null;
const run = `${Date.now()}`.slice(-6);
const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${got}`}`);
  if (!pass) process.exitCode = 1;
};

const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, timezoneId: "America/New_York" };
let phones = 0;

async function visitor(name, { email = null, profile = true, gender = "woman", level = 3 } = {}) {
  const ctx = await browser.newContext(phone);
  if (!process.env.E2E_FONTS) await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (email) {
    const post = (path, data) => ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
    await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    const { value } = await (await ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
    const signedIn = await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
    if (!signedIn.ok()) throw new Error(`sign in ${email}: ${await signedIn.text()}`);
    if (profile) {
      const [firstName, lastName] = name.split(" ");
      const saved = await ctx.request.put(`${BASE}/api/me/profile`, {
        data: { firstName, lastName, phone: `+1512${run}${phones++}`, dob: "1990-05-04", gender, level, instagram: "secret.handle" },
      });
      if (!saved.ok()) throw new Error(`profile ${name}: ${await saved.text()}`);
    }
  }
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { ctx, api, page };
}
const shot = async (page, name) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

const at = (n) => ({ email: `${n}${run}@test.com` });
const [org, noa, dan, stranger, unfinished, nobody] = await Promise.all([
  visitor("Andrew Test", { email: `org${run}@admin.test`, gender: "man" }),
  visitor("Noa Levy", at("noa")),
  visitor("Dan Mizrahi", { ...at("dan"), gender: "man", level: 4 }),
  visitor("Sam Stranger", { ...at("sam"), gender: "man" }),
  visitor("Una Unfinished", { ...at("una"), profile: false }),
  visitor("Signed out"),
]);

const DAY = 24 * 3600e3;
/** A night with Noa and Dan on it; with scores, it's played (Noa's side wins, ties or loses) and finished. */
async function night(name, startsAt, scores, people = [noa, dan]) {
  const { body } = await org.api("POST", "/sessions", { name, venue: "Ultra Padel", startsAt, durationMin: 120, courts: 1, maxPlayers: 8, pointsPerMatch: 24, format: "americano" });
  const path = `/sessions/${body.id}`;
  await org.api("POST", `${path}/status`, { action: "open" });
  const code = (await org.api("GET", path)).body.inviteCode;
  for (const p of people) await p.api("POST", `/join/${code}`, {});
  if (!scores) return { path, code };
  for (const guestName of ["Maya", "Ben"]) await org.api("POST", `${path}/players`, { guestName });
  await org.api("POST", `${path}/status`, { action: "start" });
  for (const [i, forNoa] of scores.entries()) {
    if (i > 0) await org.api("POST", `${path}/rounds`, {});
    const d = (await org.api("GET", path)).body;
    const me = d.players.find((p) => p.name === "Noa Levy").id;
    const m = d.rounds.flatMap((r) => r.matches).find((x) => x.status === "pending");
    const a = m.a.includes(me) ? forNoa : 24 - forNoa;
    const r = await org.api("POST", `/matches/${m.id}/score`, { scoreA: a, scoreB: 24 - a });
    if (r.status !== 200) throw new Error(JSON.stringify(r));
  }
  return { path, code };
}
const finish = (n) => org.api("POST", `${n.path}/status`, { action: "complete" });

const first = await night("Thursday Padel", Date.now() - 14 * DAY, [14, 12, 10]);
const second = await night("Open Night", Date.now() - 7 * DAY, [15, 13]);
await finish(first);
await finish(second);
const cancelled = await night("TEST COPY", Date.now() - 6 * DAY, [24]);
await org.api("POST", `${cancelled.path}/status`, { action: "cancel" });
const next = await night("Social Mexicano", Date.now() + 7 * DAY, null);
await night("Noa's other night", Date.now() + 14 * DAY, null, [noa]);
const left = await night("Night she left", Date.now() + 15 * DAY, null, [noa]);
await noa.api("POST", `${left.path}/leave`, {});

const { path } = (await noa.api("GET", "/me/page")).body;
const slug = path.split("/").pop();
const seenBy = async (v) => (await v.api("GET", `/players/${slug}`)).body;
ok("the address ends in a random code", /^\/p\/noa-[0-9a-f]{12}$/.test(path), path);
ok("the same address every time", (await noa.api("GET", "/me/page")).body.path === path);

const mine = await seenBy(noa);
ok("finished nights add up, the cancelled test doesn't", JSON.stringify(mine.stats) === JSON.stringify({ points: 64, games: 5, wins: 3, losses: 1, ties: 1, nights: 2 }), JSON.stringify(mine.stats));
const results = (await nobody.api("GET", `/results/${first.code}`)).body.standings.filter((r) => r.ranked);
const place = mine.past.find((n) => n.name === "Thursday Padel").place;
ok("the place matches the night's results page", place.rank === results.findIndex((r) => r.name === "Noa Levy") + 1 && place.of === results.length, JSON.stringify(place));
ok("upcoming in order, without the one she left", mine.upcoming.map((n) => n.name).join() === "Social Mexicano,Noa's other night", JSON.stringify(mine.upcoming));

const out = await nobody.ctx.request.get(`${BASE}/api/players/${slug}`);
const text = await out.text();
const pub = JSON.parse(text);
ok("signed out: level, stats and past nights", pub.level === 3 && pub.stats.points === 64 && pub.past.length === 2);
ok("signed out: only how many nights are coming up", pub.upcoming === null && pub.upcomingCount === 2 && !text.includes("Social Mexicano") && !text.includes("Ultra Padel"));
ok("signed out: no way to the nights, no photo", pub.past.every((n) => n.code === null) && pub.photo === null);
ok("nothing private in it", !/Levy|test\.com|\+1512|1990|secret\.handle|dob|phone|email|instagram/i.test(text), text);
const half = await seenBy(unfinished);
ok("signed in without a profile: asked to finish it", half.viewer === "unfinished" && half.upcoming === null);
const sam = await seenBy(stranger);
ok("another member: upcoming nights, but no link to them", sam.viewer === "member" && sam.upcoming.length === 2 && sam.upcoming.every((n) => n.code === null) && sam.past.every((n) => n.code === null));
const friend = await seenBy(dan);
ok("someone from the same nights: links to those only", friend.past.every((n) => n.code) && friend.upcoming[0].code === next.code && friend.upcoming[1].code === null);

// Photo: the owner and people from the same night, as GET /photos/:id enforces.
const swatch = await browser.newPage({ viewport: { width: 480, height: 480 } });
await swatch.setContent('<body style="margin:0;background:#1c8a5b">');
const jpeg = await swatch.screenshot({ type: "jpeg" });
await dan.ctx.request.put(`${BASE}/api/me/photo`, { data: jpeg, headers: { "content-type": "image/jpeg" } });
const dans = (await dan.api("GET", "/me/page")).body.path.split("/").pop();
const photoFor = async (v) => (await v.api("GET", `/players/${dans}`)).body.photo;
ok("photo: same night yes, stranger and signed out no", !!(await photoFor(noa)) && !(await photoFor(stranger)) && !(await photoFor(nobody)));

const html = await nobody.ctx.request.get(BASE + path);
const shell = await html.text();
ok("link preview: name and numbers", shell.includes('content="Noa L. plays at BH Padel"') && shell.includes("Intermediate. 64 points won, 5 games played, 60% wins."), shell.slice(0, 1500));
ok("kept out of search engines", html.headers()["x-robots-tag"] === "noindex");
ok("a made-up link leads nowhere", (await nobody.api("GET", "/players/noa-000000000000")).status === 404);

// --- Screens --------------------------------------------------------------
await noa.page.goto(`${BASE}/app`);
await noa.page.getByRole("heading", { name: /Hey/ }).waitFor();
await shot(noa.page, "home");
if (await noa.page.getByRole("dialog").count()) await noa.page.goto(BASE + path);
else {
  await noa.page.getByRole("button", { name: "Menu" }).click();
  await noa.page.getByRole("menuitem", { name: "My player page" }).click();
}
await noa.page.getByRole("button", { name: "Share my page" }).waitFor();
await shot(noa.page, "own");
await nobody.page.goto(BASE + path);
await nobody.page.getByText("Noa L. is signed up for 2 nights").waitFor();
await shot(nobody.page, "signed-out");
await stranger.page.goto(BASE + path);
await stranger.page.getByText("Noa's other night").waitFor();
await shot(stranger.page, "member");
ok("no share box on someone else's page", (await stranger.page.getByRole("button", { name: "Share my page" }).count()) === 0);
await noa.page.goto(`${BASE}/p/${dans}`);
await noa.page.waitForLoadState("networkidle");
await shot(noa.page, "with-photo");
await unfinished.page.goto(BASE + path);
await unfinished.page.getByRole("button", { name: "Finish my profile" }).waitFor();
await org.page.goto(`${BASE}/app/members`);
await org.page.getByRole("link", { name: "Player page of Noa Levy" }).first().waitFor();

await noa.page.goto(BASE + path);
await noa.page.getByRole("button", { name: "Get a new link" }).click();
await noa.page.getByRole("alertdialog").getByRole("button", { name: "Get a new link" }).click();
await noa.page.waitForURL((u) => u.pathname.startsWith("/p/") && u.pathname !== path);
ok("a new link replaces the old one", (await nobody.api("GET", `/players/${slug}`)).status === 404 && (await seenBy(noa)) !== null);
await nobody.page.goto(BASE + path);
await nobody.page.getByText("That player page doesn't exist").waitFor();
await browser.close();
