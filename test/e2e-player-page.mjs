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
  page.setDefaultTimeout(8000);
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { ctx, api, page };
}
const shot = async (page, name, fullPage = true) => {
  if (!SHOTS) return;
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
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
const board = (await nobody.api("GET", `/results/${first.code}`)).body;
ok("results: profile links only when signed in", board.players.every((p) => !("page" in p)) && (await dan.api("GET", `/results/${first.code}`)).body.players.find((p) => p.name === "Noa Levy").page === path);
const results = board.standings.filter((r) => r.ranked);
const place = mine.past.find((n) => n.name === "Thursday Padel").place;
ok("the place matches the night's results page", place.rank === results.findIndex((r) => r.name === "Noa Levy") + 1 && place.of === results.length, JSON.stringify(place));
ok("upcoming in order, without the one she left", mine.upcoming.map((n) => n.name).join() === "Social Mexicano,Noa's other night", JSON.stringify(mine.upcoming));

const out = await nobody.api("GET", `/players/${slug}`);
ok("signed out: name and scoring, and not one thing more", Object.keys(out.body).sort().join() === "name,past,path,photo,stats,viewer" && out.body.name === "Noa L." && out.body.photo === null && out.body.stats.points === 64 && !/Taurus|secret|Ultra|Mexicano|Levy|birthday|level/.test(JSON.stringify(out.body)), JSON.stringify(out));
ok("signed out: the nights she played, without links or places; the cancelled one isn't there", out.body.past.map((n) => n.name).join() === "Open Night,Thursday Padel" && out.body.past.every((n) => n.code === null), JSON.stringify(out.body.past));
ok("signed out: the scoring is the same as on the full profile", JSON.stringify(out.body.stats) === JSON.stringify(mine.stats));
ok("signed in without a profile: finish it first", (await unfinished.api("GET", `/players/${slug}`)).status === 403);
const own = (await unfinished.api("GET", "/me/page")).body.path.split("/").pop();
ok("their own opens all the same", (await unfinished.api("GET", `/players/${own}`)).body.viewer === "you");
const text = JSON.stringify(await seenBy(stranger));
ok("nothing private in it", !/Levy|test\.com|\+1512|1990|dob|phone|email/i.test(text.replace("secret.handle", "")), text);
const early = JSON.parse(text);
ok("birthday without the year, zodiac sign and Instagram, without her doing anything", early.birthday?.day === 4 && early.birthday.sign === "Taurus" && early.instagram === "secret.handle" && early.shows === null, text);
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
ok("photo: same night yes, stranger no", !!(await photoFor(noa)) && (await photoFor(stranger)) === null);

const html = await nobody.ctx.request.get(BASE + path);
const shell = await html.text();
ok("link preview: name and scoring only", shell.includes('content="Noa L. plays at BH Padel"') && shell.includes("64 points won, 5 games played, 60% won.") && !/Intermediate|Taurus|secret\.handle/.test(shell), shell.slice(0, 1500));
// The photo is public only once its owner says so, and stops being when they take that back.
const anon = async () => ({ page: (await nobody.api("GET", `/players/${dans}`)).body.photo, file: (await nobody.ctx.request.get(BASE + (await dan.api("GET", "/me/profile")).body.user.photo)).status() });
const off = await anon();
await dan.api("PATCH", "/me/profile", { publicPhoto: true });
const on = await anon();
if (SHOTS) {
  await nobody.page.goto(`${BASE}/p/${dans}`);
  await nobody.page.getByText("JOIN ME").waitFor();
  await nobody.page.waitForLoadState("networkidle");
  await shot(nobody.page, "public-photo");
}
await dan.api("PATCH", "/me/profile", { publicPhoto: false });
const offAgain = await anon();
ok("photo signed out: only while its owner has it on", off.page === null && off.file === 401 && !!on.page && on.file === 200 && offAgain.page === null && offAgain.file === 401, JSON.stringify({ off, on, offAgain }));
ok("kept out of search engines", html.headers()["x-robots-tag"] === "noindex");
ok("a made-up link leads nowhere", (await noa.api("GET", "/players/noa-000000000000")).status === 404);

// --- Screens --------------------------------------------------------------
// Nothing pops up about what others see; the switches are in her details.
await noa.api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis", "texts"], instagram: "noa.plays" });
await noa.page.goto(`${BASE}/app`);
// Her number isn't confirmed yet, which is the one thing asked.
await noa.page.getByRole("button", { name: "Text me a code" }).click();
await noa.page.getByRole("button", { name: "Do this later" }).click();
await noa.page.getByRole("dialog").waitFor({ state: "detached" });
await shot(noa.page, "home", false);
const shared = await seenBy(stranger);
ok("a changed Instagram shows, still without the year", shared.birthday?.day === 4 && shared.instagram === "noa.plays" && !JSON.stringify(shared).includes("1990"));
await noa.page.goto(`${BASE}/app`);
await noa.page.getByRole("button", { name: "Menu" }).click();
await noa.page.getByRole("menuitem", { name: "My profile" }).click();
await noa.page.getByRole("button", { name: "Share my profile" }).waitFor();
await shot(noa.page, "own");

// Someone the link was sent to: the public version, and both ways in.
await nobody.page.goto(BASE + path);
const join = nobody.page.getByRole("link", { name: "JOIN ME" });
await join.waitFor();
await shot(nobody.page, "public");
const member = await nobody.page.getByRole("link", { name: "Sign in to see the full profile" }).getAttribute("href");
ok("members sign in and come back to the profile", member === `/login?next=${encodeURIComponent(path)}`, member);
await join.click();
await nobody.page.waitForURL((u) => u.pathname === "/register");
await shot(nobody.page, "join");
await unfinished.page.goto(BASE + path);
await unfinished.page.waitForURL((u) => ["/activate", "/profile"].includes(u.pathname) && u.searchParams.get("next") === path);

// Tapping a name: who's signed up, the final table, and the results on a night's link.
await dan.api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis", "texts"] });
await dan.page.goto(BASE + next.path.replace("/sessions/", "/app/sessions/"));
await dan.page.getByRole("link", { name: "Noa Levy" }).first().waitFor();
await shot(dan.page, "roster");
await dan.page.getByRole("link", { name: "Noa Levy" }).first().click();
await dan.page.getByRole("link", { name: "@noa.plays" }).waitFor();
ok("Instagram opens Instagram", (await dan.page.getByRole("link", { name: "@noa.plays" }).getAttribute("href")) === "https://www.instagram.com/noa.plays/");
ok("no share box on someone else's page", (await dan.page.getByRole("button", { name: "Share my profile" }).count()) === 0);
await shot(dan.page, "member");
await dan.page.getByRole("button", { name: "Back" }).click();
await dan.page.getByRole("link", { name: "Noa Levy" }).first().waitFor();
await dan.page.goto(`${BASE}/join/${first.code}`);
await dan.page.getByRole("table").getByRole("link", { name: "Noa Levy" }).waitFor();
await shot(dan.page, "results");
await nobody.page.goto(`${BASE}/join/${first.code}`);
await nobody.page.getByRole("table").getByText("Noa Levy").waitFor();
ok("results signed out: plain names", (await nobody.page.getByRole("table").getByRole("link").count()) === 0);
await org.page.goto(BASE + next.path.replace("/sessions/", "/app/sessions/"));
await org.page.getByRole("button", { name: "Noa Levy", exact: true }).first().click();
await org.page.getByRole("dialog").getByRole("link", { name: "See profile" }).waitFor();
ok("an organizer's tap still opens level and phone, with the profile in it", true);

// Hiding it again.
await noa.page.goto(`${BASE}/profile`);
await noa.page.getByRole("switch", { name: "Show my birthday on my profile" }).click();
await noa.page.waitForTimeout(300);
await shot(noa.page, "form");
await noa.page.getByRole("button", { name: "Save changes" }).click();
await noa.page.getByRole("button", { name: "Saved" }).waitFor();
const after = await seenBy(stranger);
ok("hidden again from the profile form; Instagram stays", after.birthday === null && after.instagram === "noa.plays");
await browser.close();
