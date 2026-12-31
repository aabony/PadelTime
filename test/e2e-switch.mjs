// "Switch players", end to end against a running `wrangler dev` on :8787:
// the same button and window on the game being played and on the next one,
// for ordinary nights and for nights where teams stay together.
// Run with: node test/e2e-switch.mjs [screenshot-dir]
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
const SHOTS = process.argv[2] ?? null;
const run = `${Date.now()}`.slice(-6);
const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${got}`}`);
  if (!pass) process.exitCode = 1;
};

const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
let phones = 0;

async function signIn(name, email) {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const post = (path, data) => ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
  await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { value } = await (await ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
  await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
  const [firstName, lastName] = name.split(" ");
  const saved = await ctx.request.put(`${BASE}/api/me/profile`, {
    data: { firstName, lastName, phone: `+1512${run}${phones++}`, dob: "1990-05-04", gender: "woman", level: 3 },
  });
  if (!saved.ok()) throw new Error(`profile ${name}: ${await saved.text()}`);
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { api, page };
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

const [org, player] = await Promise.all([signIn("Andrew Test", `org${run}@admin.test`), signIn("Noa Levy", `noa${run}@test.com`)]);
const NAMES = ["Kevin Marsh", "Dana Cole", "Leah Stone", "Sam Frost", "Maya Bell", "Noah Pike", "Tali Ross", "Evan Hale", "Rina Woods"];

/** A live night on two courts: Noa and some guests. */
async function liveNight(guests, extra = {}) {
  const { body: made } = await org.api("POST", "/sessions", { name: "Thursday Padel", courts: 2, maxPlayers: 24, pointsPerMatch: 16, format: "americano", beginnerCourt: false, ...extra });
  const at = `/sessions/${made.id}`;
  await org.api("POST", `${at}/status`, { action: "open" });
  await player.api("POST", `/join/${(await org.api("GET", at)).body.inviteCode}`, {});
  for (const guestName of NAMES.slice(0, guests)) await org.api("POST", `${at}/players`, { guestName });
  await org.api("POST", `${at}/status`, { action: "start_checkin" });
  await org.api("POST", `${at}/status`, { action: "checkin_all" });
  const started = await org.api("POST", `${at}/status`, { action: "start" });
  if (started.status !== 200) throw new Error(`start: ${JSON.stringify(started.body)}`);
  // Round 2 waits for the first score, or for the organizer to ask.
  await org.api("POST", `${at}/rounds`, { force: true });
  const get = async () => (await org.api("GET", at)).body;
  await org.page.goto(`${BASE}/app${at}`);
  return { at, get };
}
const everyone = (m) => [...m.a, ...m.b];
const sheet = org.page.locator(".fixed");
const suggested = org.page.getByTestId("suggested");
const strip = org.page.getByTestId("sitting-out");
const accept = async () => {
  await suggested.getByRole("button", { name: /^Put .* on$/ }).click();
  await sheet.waitFor({ state: "detached", timeout: 10000 });
};

// --- Any night: ten players, two sitting -----------------------------------
{
  const { at, get } = await liveNight(9);
  let d = await get();
  const name = (id) => d.players.find((p) => p.id === id).name;
  const [playing, next] = d.rounds;
  const game = next.matches.find((m) => m.court === 1);
  const off = game.a[0];

  const buttons = org.page.getByRole("button", { name: /^Switch players/ });
  await buttons.first().waitFor();
  ok("the same button on both games of both courts", (await buttons.count()) === 4 && new Set(await buttons.allInnerTexts()).size === 1, await buttons.allInnerTexts());
  const fits = await buttons.evaluateAll((all) => all.every((b) => b.scrollWidth <= b.clientWidth));
  ok("the button's words fit on a small phone", fits);
  await shot(org.page, "1-courts");

  await org.page.getByRole("button", { name: "Switch players, next game, Court 1" }).click();
  await sheet.getByText("Who's not playing this one?").waitFor();
  await shot(org.page, "2-who");
  await sheet.getByRole("button", { name: name(off), exact: true }).click();
  await suggested.waitFor();
  await shot(org.page, "3-suggestion");
  await accept();
  d = await get();
  const after = d.rounds[1];
  const on = everyone(after.matches.find((m) => m.id === game.id)).find((id) => !everyone(game).includes(id));
  ok("one tap puts the suggested player on, the other sits this one", !!on && next.byes.includes(on) && after.byes.includes(off) && !after.byes.includes(on));
  ok("nobody else moves", JSON.stringify(after.matches.filter((m) => m.id !== game.id)) === JSON.stringify(next.matches.filter((m) => m.id !== game.id)));
  ok("they're out for that round only", d.players.find((p) => p.id === off).awayRound === after.number);
  ok("players can't see who's taking a break", (await player.api("GET", at)).body.players.every((p) => p.awayRound == null));
  await strip.getByText(name(off)).waitFor();
  await strip.scrollIntoViewIfNeeded();
  await shot(org.page, "4-sitting-out");

  ok("only the organizer brings someone back", (await player.api("POST", `${at}/players/${off}/back`, {})).status === 403);
  await strip.getByRole("button", { name: `${name(off)} is back` }).click();
  await strip.waitFor({ state: "detached" });
  d = await get();
  ok("Back before it starts: they get their place again", JSON.stringify(d.rounds[1].matches) === JSON.stringify(next.matches) && d.rounds[1].byes.includes(on));

  // Off again; a reshuffle of the round leaves them out of it.
  await org.api("POST", `${at}/rounds/${next.id}/swap`, { out: off, in: on });
  const redeal = await org.api("DELETE", `${at}/rounds/${next.id}`);
  await org.api("POST", `${at}/rounds`, { force: true });
  d = await get();
  ok("a reshuffled round still leaves them out", redeal.status === 200 && d.rounds[1].number === 2 && d.rounds[1].byes.includes(off), JSON.stringify(d.rounds[1]));

  // The game being played: same window.
  const now = playing.matches.find((m) => m.court === 2);
  await org.page.reload();
  await org.page.getByRole("button", { name: "Switch players, Court 2" }).click();
  await sheet.getByRole("button", { name: name(now.b[1]), exact: true }).click();
  await accept();
  d = await get();
  ok("works the same on the game being played", d.rounds[0].byes.includes(now.b[1]) && !everyone(d.rounds[0].matches.find((m) => m.id === now.id)).includes(now.b[1]));

  // Play on: round 3 deals them back in as usual, and a scored game is locked.
  for (const m of d.rounds[0].matches) await org.api("POST", `/matches/${m.id}/score`, { scoreA: 10, scoreB: 6 });
  const locked = await org.api("POST", `${at}/rounds/${playing.id}/swap`, { out: now.a[0], in: now.b[1] });
  ok("a game with a score can't be changed", locked.status === 400);
  d = await get();
  ok("back in the draw by themselves the round after", d.rounds[2]?.number === 3 && d.rounds[2].matches.some((m) => everyone(m).includes(off)), JSON.stringify(d.rounds[2]));
}

// --- Teams stay together: whole teams move ----------------------------------
{
  const { get } = await liveNight(9, { fixedTeams: true });
  let d = await get();
  const name = (id) => d.players.find((p) => p.id === id).name;
  const game = d.rounds[1].matches.find((m) => m.court === 1);
  const resting = [...d.rounds[1].byes].sort().join();
  await org.page.getByRole("button", { name: "Switch players, next game, Court 1" }).click();
  await sheet.getByRole("button", { name: name(game.a[0]), exact: true }).click();
  await suggested.waitFor();
  // Another team instead of a stand-in: listed below, unless it's already the suggestion.
  const team = sheet.getByRole("button", { name: new RegExp(resting.split(",").map(name).flatMap((x, _, l) => [l.join(" \\+ "), [...l].reverse().join(" \\+ ")]).join("|")) });
  if (await team.count()) await team.first().click();
  await shot(org.page, "5-team");
  await accept();
  d = await get();
  const after = d.rounds[1];
  ok("a team comes on for a team", [...after.matches.find((m) => m.id === game.id).a].sort().join() === resting && [...after.byes].sort().join() === [...game.a].sort().join());
  ok("one row brings the team back", (await strip.getByRole("button").count()) === 1);
  await strip.getByRole("button").click();
  await strip.waitFor({ state: "detached" });
  d = await get();
  const again = d.rounds[1].matches.find((m) => m.id === game.id);
  ok("and both get their places again", [...again.a].sort().join() === [...game.a].sort().join() && d.players.every((p) => p.awayRound == null));
}

await browser.close();
