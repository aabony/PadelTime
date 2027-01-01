// Player, organizer and admin roles, end to end against a running `wrangler dev` on :8787.
// Run with: node test/e2e-roles.mjs [screenshot-dir]
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE ?? "http://127.0.0.1:8787";
const SHOTS = process.argv[2] ?? null;
const run = `${Date.now()}`.slice(-6);
const ok = (what, pass, got = "") => {
  console.log(`${pass ? "ok  " : "FAIL"} ${what}${pass ? "" : ` ${JSON.stringify(got)}`}`);
  if (!pass) process.exitCode = 1;
};
const browser = await chromium.launch().catch(() => chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }));
let phones = 0;
async function visitor(name, email) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, (r) => r.abort());
  const post = (path, data) => ctx.request.post(`${BASE}${path}`, { data, headers: { origin: BASE } });
  await post("/api/auth/email-otp/send-verification-otp", { email, type: "sign-in" });
  const { value } = await (await ctx.request.get(`${BASE}/api/dev/otp?email=${encodeURIComponent(email)}`)).json();
  await post("/api/auth/sign-in/email-otp", { email, otp: String(value).match(/\d{6}/)[0] });
  const [firstName, lastName] = name.split(" ");
  const api = async (method, path, data) => {
    const r = await ctx.request.fetch(`${BASE}/api${path}`, { method, ...(data ? { data } : {}) });
    return { status: r.status(), body: await r.json().catch(() => null) };
  };
  await api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis", "texts"] });
  await api("PUT", "/me/profile", { firstName, lastName, phone: `+1512${run}${phones++}`, dob: "1990-05-04", gender: "man", level: 3 });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => ok(`${name}: no page error`, false, e.message));
  return { api, page, id: (await api("GET", "/me")).body.user.id };
}
const shot = async (page, name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));

const admin = await visitor("Avi Admin", `avi${run}@admin.test`);
const otto = await visitor("Otto Levy", `otto${run}@test.com`);
const pat = await visitor("Pat Cohen", `pat${run}@test.com`);
const night = { name: "Role night", format: "americano", courts: 2, maxPlayers: 8 };
const setRole = async (who, id, role) => {
  const m = (await admin.api("GET", "/admin/members")).body.members.find((x) => x.id === id);
  return who.api("PUT", `/admin/members/${id}`, { ...m, playtomicLevel: "", role });
};

// A player.
ok("a player can't create a night", (await otto.api("POST", "/sessions", night)).status === 403);
ok("a player can't open payment details", (await otto.api("GET", "/me/payout")).status === 403);
ok("a player can't save payment details", (await otto.api("PUT", "/me/payout", { venmo: "@x" })).status === 403);
ok("a player can't upgrade themselves", (await setRole(otto, otto.id, "organizer")).status === 403);
const sneaky = await otto.api("PATCH", "/me/profile", { isOrganizer: true, isAdmin: true, role: "admin" });
ok("nor through their own profile", !sneaky.body.user?.isOrganizer && !(await otto.api("GET", "/me")).body.user.isOrganizer, sneaky);
await otto.page.goto(`${BASE}/app`);
await otto.page.getByRole("heading", { name: /Hey/ }).waitFor();
await otto.page.addStyleTag({ content: ".fixed.inset-0{display:none!important}" }); // a sheet asking for details would cover the menu
await otto.page.getByRole("button", { name: "Menu" }).click();
ok("a player's home and menu have nothing for organizers", (await otto.page.getByText(/New session|Payment Settings|Members/).count()) === 0);

// The admin upgrades them, on the Members page.
const p = admin.page;
await p.goto(`${BASE}/app/members`);
await p.getByLabel("Edit Otto Levy").last().click();
await p.getByRole("button", { name: "Organizer", exact: true }).click();
await p.getByRole("button", { name: "Organizer", exact: true }).scrollIntoViewIfNeeded();
await shot(p, "1-pick-role");
await p.getByRole("button", { name: "Save" }).click();
await p.getByText("Saved Otto Levy").waitFor();
await p.getByLabel("Search members").fill("otto");
await shot(p, "2-members-badge");
ok("an organizer", (await otto.api("GET", "/me")).body.user.isOrganizer === true);
ok("isn't an admin", (await otto.api("GET", "/me")).body.user.isAdmin === false);

// An organizer.
const mine = await otto.api("POST", "/sessions", night);
ok("creates a night", mine.status === 200, mine);
ok("saves payment details", (await otto.api("PUT", "/me/payout", { venmo: "@otto-levy" })).status === 200);
const detail = await otto.api("GET", `/sessions/${mine.body.id}`);
ok("runs their own night", detail.body.myRole === "organizer" && (await otto.api("PATCH", `/sessions/${mine.body.id}`, { name: "Otto's night" })).status === 200, detail.body.myRole);
const theirs = await admin.api("POST", "/sessions", night);
ok("can't run someone else's", (await otto.api("PATCH", `/sessions/${theirs.body.id}`, { name: "Mine now" })).status === 403);
ok("can't see the members list", (await otto.api("GET", "/admin/members")).status === 403);
ok("can't upgrade others", (await setRole(otto, pat.id, "organizer")).status === 403);
ok("admin runs the organizer's night", (await admin.api("GET", `/sessions/${mine.body.id}`)).body.myRole === "organizer");
await otto.page.goto(`${BASE}/app`);
await otto.page.getByRole("button", { name: "New session" }).waitFor();
await otto.page.addStyleTag({ content: ".fixed.inset-0{display:none!important}" }); // the "confirm your number" sheet, for the picture
await otto.page.getByRole("button", { name: "Menu" }).click();
ok("sees New session and Payment Settings, not Members", (await otto.page.getByRole("menuitem", { name: "Payment Settings" }).count()) === 1 && (await otto.page.getByRole("menuitem", { name: "Members" }).count()) === 0);
await shot(otto.page, "3-organizer-home");

// Locks and bad values.
ok("the admin can't change their own role", (await setRole(admin, admin.id, "player")).status === 400);
ok("an unknown role is refused", (await setRole(admin, pat.id, "owner")).status === 400);
await admin.api("PUT", `/admin/members/${otto.id}`, { firstName: "Otto", lastName: "Levi" });
ok("an edit that doesn't mention the role keeps it", (await otto.api("GET", "/me")).body.user.isOrganizer === true);
ok("made admin", (await setRole(admin, pat.id, "admin")).status === 200 && (await pat.api("GET", "/admin/members")).status === 200);

// Back to a player: the nights they created are no longer theirs to run.
await setRole(admin, otto.id, "player");
ok("a former organizer can't create", (await otto.api("POST", "/sessions", night)).status === 403);
ok("or run their old night", (await otto.api("PATCH", `/sessions/${mine.body.id}`, { name: "x" })).status === 403 && (await otto.api("GET", `/sessions/${mine.body.id}`)).body.myRole !== "organizer");
await browser.close();
