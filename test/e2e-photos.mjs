// Photos of a night, end to end against a running `wrangler dev` on :8787:
// who can add, see and delete them, and the screens on a phone.
// Run with: node test/e2e-photos.mjs [screenshot-dir] [photo.jpg ...]
// With no pictures given, it uses plain ones it makes itself.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
const [SHOTS = null, ...PICTURES] = process.argv.slice(2);
const run = `${Date.now()}`.slice(-6);
const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${got}`}`);
  if (!pass) process.exitCode = 1;
};

const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
let phones = 0;

async function signIn(name, email) {
  const ctx = await browser.newContext(phone);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  if (email) {
    const post = (path, data) => ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
    await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
    const { value } = await (await ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
    const signedIn = await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
    if (!signedIn.ok()) throw new Error(`sign in ${email}: ${await signedIn.text()}`);
    const [firstName, lastName] = name.split(" ");
    const saved = await ctx.request.put(`${BASE}/api/me/profile`, {
      data: { firstName, lastName, phone: `+1512${run}${phones++}`, dob: "1990-05-04", gender: "woman", level: 3 },
    });
    if (!saved.ok()) throw new Error(`profile ${name}: ${await saved.text()}`);
  }
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { ctx, api, page };
}
const shot = async (page, name) => SHOTS && page.screenshot({ path: `${SHOTS}/${name}.png` });

const [org, noa, dan, late, stranger, nobody] = await Promise.all([
  signIn("Andrew Test", `org${run}@admin.test`),
  signIn("Noa Levy", `noa${run}@test.com`),
  signIn("Dan Mizrahi", `dan${run}@test.com`),
  signIn("Lior Late", `late${run}@test.com`),
  signIn("Sam Stranger", `sam${run}@test.com`),
  signIn("Signed out", null),
]);

// A night of 4 courtside and Lior on the waitlist, played and finished.
const { body: night } = await org.api("POST", "/sessions", { name: "Thursday Padel", venue: "Ultra Padel", startsAt: Date.now() - 3 * 3600e3, durationMin: 120, courts: 1, maxPlayers: 4, pointsPerMatch: 16, format: "americano" });
const at = `/sessions/${night.id}`;
await org.api("POST", `${at}/status`, { action: "open" });
const code = (await org.api("GET", at)).body.inviteCode;
for (const p of [noa, dan]) await p.api("POST", `/join/${code}`, {});
for (const guestName of ["Maya", "Ben"]) await org.api("POST", `${at}/players`, { guestName });
await late.api("POST", `/join/${code}`, {});

const pictures = PICTURES.length > 0 ? PICTURES.map((p) => ({ name: basename(p), mimeType: "image/jpeg", buffer: readFileSync(p) })) : await Promise.all(
  ["#2f5bff", "#d9fb45", "#137a37", "#b26a00", "#c02a4a", "#0f1d35", "#1c8a5b"].map(async (color, i) => {
    const p = await browser.newPage({ viewport: { width: i % 2 ? 2400 : 1600, height: i % 2 ? 1600 : 2400 } });
    await p.setContent(`<body style="margin:0;background:${color}">`);
    const buffer = await p.screenshot({ type: "jpeg" });
    await p.close();
    return { name: `p${i}.jpg`, mimeType: "image/jpeg", buffer };
  }),
);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const send = async (who, photo = jpeg, thumb = jpeg) => {
  const file = (buffer) => ({ name: "p.jpg", mimeType: "image/jpeg", buffer });
  return (await who.ctx.request.post(`${BASE}/api${at}/photos`, { multipart: { photo: file(photo), thumb: file(thumb) } })).status();
};

ok("no photos before the night is over", (await send(noa)) === 400);
await org.api("POST", `${at}/status`, { action: "start" });
let d = (await org.api("GET", at)).body;
const statuses = d.players.map((p) => `${p.name} ${p.status}`).join(", ");
for (const m of d.rounds[0].matches) await org.api("POST", `/matches/${m.id}/score`, { scoreA: 10, scoreB: 6 });
await org.api("POST", `${at}/status`, { action: "complete" });
d = (await org.api("GET", at)).body;
ok("the night is over", d.status === "complete", `${d.status}: ${statuses}`);

// --- On screen: nothing yet, then a player adds photos --------------------
await noa.page.goto(`${BASE}/app${at}`);
await noa.page.getByRole("button", { name: "Add photos" }).waitFor();
await noa.page.getByRole("button", { name: "Add photos" }).scrollIntoViewIfNeeded();
await shot(noa.page, "1-no-photos-yet");
await noa.page.getByLabel("Photos to add").setInputFiles(pictures);
await noa.page.getByRole("button", { name: /Adding \d of/ }).waitFor();
await shot(noa.page, "2-adding");
await noa.page.getByRole("heading", { name: `Photos (${pictures.length})` }).waitFor({ timeout: 60000 });
await noa.page.getByRole("button", { name: "Add photos" }).waitFor();
await noa.page.waitForLoadState("networkidle");
await noa.page.getByRole("heading", { name: /Photos/ }).evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 90));
await shot(noa.page, "3-photos-with-results");
ok("the grid starts with six", (await noa.page.getByRole("button", { name: /^Open photo/ }).count()) === Math.min(6, pictures.length));

const list = (await dan.api("GET", `${at}/photos`)).body;
ok("another player sees them, by name, and can't delete them", list.photos.length === pictures.length && list.photos.every((p) => p.by === "Noa Levy" && !p.canDelete), JSON.stringify(list));
const first = list.photos[0].id;
const full = await dan.ctx.request.get(`${BASE}/api${at}/photos/${first}`);
const thumb = await dan.ctx.request.get(`${BASE}/api${at}/photos/${first}?size=thumb`);
const [fullBytes, thumbBytes] = [await full.body(), await thumb.body()];
ok("both sizes open, privately cached", full.status() === 200 && /^private/.test(full.headers()["cache-control"]) && thumbBytes.length < fullBytes.length);
ok("no camera or location details in what's kept", !fullBytes.includes("Exif") && !thumbBytes.includes("Exif"));

// --- Who gets nothing -----------------------------------------------------
for (const [who, name, status] of [[late, "waitlist", 403], [stranger, "someone else signed in", 403], [nobody, "signed out", 401]]) {
  const got = [(await who.api("GET", `${at}/photos`)).status, (await who.api("GET", `${at}/photos/${first}`)).status, await send(who)];
  ok(`${name}: can't list, open or add`, got.every((s) => s === status), got.join());
}
const other = (await org.api("POST", "/sessions", { name: "Other", courts: 1, maxPlayers: 4, pointsPerMatch: 16, format: "americano" })).body;
ok("a photo only opens under its own night", (await org.api("GET", `/sessions/${other.id}/photos/${first}`)).status === 404);
ok("only real JPEGs", (await send(noa, Buffer.from("<svg onload=alert(1)>"))) === 400);
ok("not over the size limit", (await send(noa, Buffer.concat([jpeg, Buffer.alloc(7_000_000)]))) === 413);

// --- Looking at them, and deleting ----------------------------------------
await dan.page.goto(`${BASE}/join/${code}`);
await dan.page.getByRole("button", { name: /^Open photo 2 / }).click();
const viewer = dan.page.getByRole("dialog", { name: "Photos from the night" });
await viewer.getByText(`2 of ${pictures.length}`).waitFor();
await dan.page.waitForLoadState("networkidle");
await shot(dan.page, "4-one-photo");
ok("a player has no delete button on someone else's photo", (await viewer.getByRole("button", { name: "Delete photo" }).count()) === 0);
await dan.page.keyboard.press("ArrowRight");
await viewer.getByText(`3 of ${pictures.length}`).waitFor();
await dan.page.keyboard.press("Escape");
await viewer.waitFor({ state: "detached" });
ok("the player can't delete it through the API either", (await dan.api("DELETE", `${at}/photos/${first}`)).status === 403);

await noa.page.getByRole("button", { name: /^Open photo 1 / }).click();
await noa.page.getByRole("button", { name: "Delete photo" }).click();
await noa.page.getByRole("alertdialog").getByRole("button", { name: "Delete photo" }).click();
await noa.page.getByText(`1 of ${pictures.length - 1}`).waitFor();
ok("her own photo is gone for everyone", (await dan.api("GET", `${at}/photos/${first}`)).status === 404);
ok("the organizer can delete anyone's", (await org.api("DELETE", `${at}/photos/${list.photos[1].id}`)).status === 200);

await nobody.page.goto(`${BASE}/join/${code}`);
await nobody.page.getByText("to see and add photos").waitFor();
ok("signed out, the results page shows no photos", (await nobody.page.locator('img[src*="/photos/"]').count()) === 0);
await nobody.page.getByText("to see and add photos").scrollIntoViewIfNeeded();
await shot(nobody.page, "5-signed-out");

// A file that isn't a picture says so, and doesn't stop the rest.
await dan.page.getByLabel("Photos to add").setInputFiles([{ name: "x.jpg", mimeType: "image/jpeg", buffer: Buffer.from("nope") }, pictures[0]]);
await dan.page.getByText("1 photo couldn't be opened").waitFor({ timeout: 20000 });
ok("a broken file is reported and the good one still goes up", (await dan.api("GET", `${at}/photos`)).body.photos.some((p) => p.canDelete));
// A lost connection keeps the photo for another try.
await dan.page.route("**/photos", (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
await dan.page.getByLabel("Photos to add").setInputFiles([pictures[1]]);
await dan.page.getByRole("button", { name: "Try it again" }).waitFor({ timeout: 20000 });
await dan.page.unroute("**/photos");
const before = (await dan.api("GET", `${at}/photos`)).body.photos.length;
await dan.page.getByRole("button", { name: "Try it again" }).click();
await dan.page.getByRole("heading", { name: `Photos (${before + 1})` }).waitFor({ timeout: 20000 });
ok("trying again after a lost connection works", true);

ok("deleting the night takes its photos along", (await org.api("DELETE", at)).status === 200 && (await noa.api("GET", `${at}/photos`)).status === 404);
await browser.close();
