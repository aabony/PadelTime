// Double opt-in for emails about new games, against a running `wrangler dev` on :8787 (no email keys
// in .dev.vars, so nothing is sent: the link is signed here with the same secret).
// Run with: node test/e2e-email-optin.mjs [screenshot-dir]
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { BASE, browser, newPhone, ok, run, signIn } from "./helpers/phones.mjs";

const SHOTS = process.argv[2] ?? null;
const shot = async (page, name) => SHOTS && (await page.screenshot({ path: `${SHOTS}/${name}.png` }));
const secret = /^BETTER_AUTH_SECRET=["']?([^"'\n]+)/m.exec(readFileSync(".dev.vars", "utf8"))[1];
const tokenFor = (id, email, until = Date.now() + 86_400_000) => `${id}.${until}.${createHmac("sha256", secret).update(`new-game-emails\n${id}\n${until}\n${email}`).digest("hex")}`;

const email = `dana${run}@test.com`;
const dana = await signIn("Dana Levy", email);
await dana.api("PATCH", "/me/profile", { asked: ["photo", "instagram", "heardFrom", "tennis"] });
const me = async () => (await dana.api("GET", "/me/profile")).body.user;
const { id } = await me();

await dana.page.goto(`${BASE}/texts`);
await dana.page.getByRole("switch", { name: "Email", exact: true }).click();
await dana.page.getByRole("button", { name: "Send it again" }).waitFor();
ok("picked, not confirmed yet", (await me()).gameEmail === true && (await me()).gameEmailConfirmed === false);
await shot(dana.page, "optin-1-picked");
await dana.page.getByRole("button", { name: "Send it again" }).click();
await dana.page.getByText("Wait a minute").waitFor();
ok("one link a minute", true);

// Opened on another device, signed out.
const other = await newPhone();
await other.page.goto(`${BASE}/confirm-email?t=${tokenFor(id, email, Date.now() - 1000)}`);
await other.page.getByText("This link has expired").waitFor();
ok("an old link doesn't confirm", (await me()).gameEmailConfirmed === false);
await shot(other.page, "optin-3-expired");
await other.page.goto(`${BASE}/confirm-email?t=${tokenFor(id, "someone@else.com")}`);
await other.page.getByText("This link has expired").waitFor();
ok("nor one for another address", (await me()).gameEmailConfirmed === false);
await other.page.goto(`${BASE}/confirm-email?t=${tokenFor(id, email)}`);
await other.page.getByText("You're on the list").waitFor();
ok("the link confirms it", (await me()).gameEmailConfirmed === true);
await shot(other.page, "optin-2-confirmed");

await dana.page.reload();
await dana.page.getByText("You're on the list").waitFor();
ok("nothing left to confirm", (await dana.page.getByRole("button", { name: "Send it again" }).count()) === 0);
await browser.close();
