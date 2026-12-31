// A team night by tapping: the invite, finding a partner, the organizer's
// screens, someone missing, the finals and the results.
// Run with: node test/e2e-teams-screens.mjs [screenshot-dir]
import { BASE, browser, newPhone, ok, run, signIn } from "./helpers/phones.mjs";

const SHOTS = process.argv[2] ?? null;
const shot = async (page, name, fullPage = false) => {
  await page.waitForTimeout(250);
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  ok(`${name}: fits the width of the phone`, !wide);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};
const button = (page, name) => page.getByRole("button", { name });
/** Scrolls something to just under the app's header. */
const top = (page, id) => page.getByTestId(id).evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 72));
const title = (page, text) => page.getByRole("heading", { name: text }).first();

const [org, dana, eli, maya, josh] = await Promise.all(
  [["Andrew Abony", "org"], ["Dana Levi", "dana"], ["Eli Roth", "eli"], ["Maya Stein", "maya"], ["Josh Katz", "josh"]].map(([n, e], i) => signIn(n, `${e}${run}@${i ? "test.com" : "admin.test"}`, 1 + (i % 4))),
);

// --- New session --------------------------------------------------------------
await org.page.goto(`${BASE}/app?new=1`);
const form = org.page.getByRole("dialog");
await form.getByLabel("Name", { exact: true }).fill("Thursday Team Padel");
await form.getByLabel("Venue").fill("Real Padel");
const day = new Date(Date.now() + 3 * 24 * 3600e3);
await form.getByLabel("When", { exact: true }).fill(`${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, "0")}-${String(day.getDate()).padStart(2, "0")}T20:00`);
await form.getByRole("textbox", { name: "Max players" }).fill("32");
await form.getByRole("textbox", { name: "Courts", exact: true }).fill("3");
await form.getByRole("button", { name: "120", exact: true }).click();
await form.getByRole("button", { name: /Team Mexicano/ }).click();
ok("the summary counts it out", /16 teams, 3 games each, then finals/.test(await form.getByTestId("team-summary").innerText()), await form.getByTestId("team-summary").innerText());
ok("16-point games, 8 rounds and the finals", /10 rounds of 16-point games: 8 for everyone/.test(await form.getByTestId("team-summary").innerText()));
await form.getByRole("group", { name: "Finals" }).scrollIntoViewIfNeeded();
await shot(org.page, "o1-new-session");
await button(form, "Create session").click();
await org.page.waitForURL(/\/app\/sessions\//);
const at = `/sessions/${org.page.url().split("/").pop()}`;
await org.api("POST", `${at}/status`, { action: "open" });
const get = async () => (await org.api("GET", at)).body;
const { inviteCode: code } = await get();
const invite = `${BASE}/join/${code}`;

// --- Players --------------------------------------------------------------------
const guest = await newPhone();
await guest.page.goto(invite);
await title(guest.page, "One partner, all night").waitFor();
await shot(guest.page, "p1-invite");

const join = async (who) => {
  await who.page.goto(invite);
  await button(who.page, "Sign up for this night").click();
  await title(who.page, "Who's your partner?").waitFor();
};
await join(eli);
await join(maya);
await join(dana);
await shot(dana.page, "p2-pick");
await button(dana.page, "Ask Eli R.").click();
await title(dana.page, "You asked Eli").waitFor();
await shot(dana.page, "p3-waiting", true);

await eli.page.reload();
await title(eli.page, "Dana wants to play with you").waitFor();
await shot(eli.page, "p4-asked");
await button(eli.page, "Not this time").click();
await title(eli.page, "Who's your partner?").waitFor();
await dana.page.reload();
await title(dana.page, "Eli can't team up this time").waitFor();
await shot(dana.page, "p5-declined", true);
await button(dana.page, "Ask Maya S.").click();
await title(dana.page, "You asked Maya").waitFor();
await maya.page.reload();
await button(maya.page, "Yes, play with Dana").click();
await title(maya.page, "You and Dana are a team").waitFor();
await dana.page.reload();
await title(dana.page, "You and Maya are a team").waitFor();
await shot(dana.page, "p6-team", true);

// Paying is one tap away, and the pay page says who the partner is.
await button(dana.page, /^Pay \$/).click();
await dana.page.getByTestId("my-partner").waitFor();
ok("the pay page names the partner", /You and Maya Stein/.test(await dana.page.getByTestId("my-partner").innerText()));
await shot(dana.page, "p7-pay");

// A partner leaves.
await maya.page.getByRole("button", { name: "Give up my spot" }).click();
await maya.page.getByRole("dialog").or(maya.page.getByRole("alertdialog")).getByRole("button", { name: "Give up my spot" }).click();
await button(maya.page, "Sign up for this night").waitFor();
await dana.page.goto(invite);
await title(dana.page, "Maya can't make it").waitFor();
await shot(dana.page, "p8-partner-left", true);

// Dana's link: a friend without an account sees who's asking, all the way through sign-up.
const link = `${invite}?with=${(await dana.api("GET", `/join/${code}`)).body.team.me.code}`;
await guest.page.goto(link);
await title(guest.page, "Dana wants you as a partner").waitFor();
await shot(guest.page, "p9-friend", true);
const next = await guest.page.getByRole("link", { name: "Sign up and play with Dana" }).getAttribute("href");
ok("signing up keeps the partner link", decodeURIComponent(next).includes("?with="), next);
await button(guest.page, "I'll come, but with someone else").click();
await guest.page.getByRole("link", { name: "Sign up for this night" }).waitFor();
await josh.page.goto(link);
await button(josh.page, "Sign up and play with Dana").click();
await title(josh.page, "You and Dana are a team").waitFor();
ok("the link made the team", true);

// Change partner, then get matched.
await button(josh.page, "Change partner").click();
await josh.page.getByRole("button", { name: "Change partner" }).last().click();
await title(josh.page, "Who's your partner?").waitFor();
await button(josh.page, /Match me with someone/).click();
await title(josh.page, "We'll find you a partner").waitFor();
await shot(josh.page, "p10-match-me", true);
await josh.api("POST", `${at}/leave`, {});

// --- Full: a pair waits together -------------------------------------------------
{
  const small = (await org.api("POST", "/sessions", { name: "Full Team Padel", venue: "Real Padel", startsAt: day.getTime(), durationMin: 120, courts: 1, maxPlayers: 4, pointsPerMatch: 16, format: "mexicano", fixedTeams: true, teamFinals: 2, priceCents: 3600, priceWomenCents: 800 })).body.id;
  await org.api("POST", `/sessions/${small}/status`, { action: "open" });
  const full = (await org.api("GET", `/sessions/${small}`)).body.inviteCode;
  for (const guestName of ["Gil Ron", "Hal Dov", "Ido Paz", "Jon Tal"]) await org.api("POST", `/sessions/${small}/players`, { guestName });
  await maya.page.goto(`${BASE}/join/${full}`);
  await button(maya.page, "Join the waitlist").click();
  await title(maya.page, "You're on the waitlist").waitFor();
  await shot(maya.page, "p11-waitlist-alone", true);
  await josh.api("POST", `/join/${full}`, { with: (await maya.api("GET", `/join/${full}`)).body.team.me.code });
  await maya.page.reload();
  await title(maya.page, "You're both on the waitlist").waitFor();
  await shot(maya.page, "p12-waitlist-pair", true);
  await button(maya.page, "I'd play with someone else too").click();
  await button(maya.page, "Only with Josh").waitFor();
}

// --- The organizer, before the night -----------------------------------------------
const firsts = "Adam,Yael,Ben,Shira,Leah,Sam,Gabe,Rina,Tamar,Omer,Tali,Zev,Lior,Ari,Naomi,Jake,Orly,Dov,Michal,Noa,Ron,Gil,Hila,Ido,Avi,Dina,Uri".split(",");
for (const [i, f] of firsts.entries()) await org.api("POST", `${at}/players`, { guestName: `${f} ${["Klein", "Levy", "Mor", "Rosen", "Shaw", "Tal", "Beck"][i % 7]}` });
await maya.api("POST", `/join/${code}`, {});
await josh.api("POST", `/join/${code}`, {});
let d = await get();
for (const [i, p] of d.players.entries()) await org.api("PATCH", `${at}/players/${p.id}`, { action: "set_level", level: 1 + (i % 4) });
const id = (first) => d.players.find((p) => p.name.startsWith(`${first} `) && p.status !== "dropped").id;
for (const [a, b] of [["Dana", "Eli"], ["Adam", "Yael"], ["Ben", "Shira"], ["Leah", "Sam"], ["Gabe", "Rina"], ["Omer", "Tali"], ["Zev", "Lior"], ["Ari", "Naomi"], ["Jake", "Orly"], ["Dov", "Michal"], ["Noa", "Ron"], ["Gil", "Hila"]])
  await org.api("PATCH", `${at}/players/${id(a)}`, { action: "set_partner", partnerId: id(b) });
await maya.api("POST", `${at}/partner`, { action: "ask", playerId: id("Josh") });
await org.page.goto(`${BASE}/app${at}`);
const card = org.page.getByTestId("teams");
await card.waitFor();
const counts = (await card.innerText()).replace(/\s+/g, " ");
ok("set, waiting and alone add up", /12 set 1 waiting 5 alone/i.test(counts), counts.slice(0, 120));
await top(org.page, "teams");
await shot(org.page, "o2-teams");
await button(card, "Pair Tamar Rosen").or(card.getByRole("button", { name: /^Pair Tamar/ })).first().click();
await shot(org.page, "o3-pair");
await org.page.getByRole("dialog").getByRole("button", { name: /^Ido/ }).click();
await org.page.getByRole("dialog").waitFor({ state: "detached" });
d = await get();
ok("Pair makes the team", d.players.find((p) => p.id === id("Tamar")).partnerId === id("Ido"));
await button(card, /^Make Maya/).click();
await org.page.waitForTimeout(500);
await button(card, "Match them for me").click();
await org.page.waitForFunction(() => /0\s*alone|1\s*alone/i.test(document.querySelector('[data-testid="teams"]').innerText));
d = await get();
ok("everyone has a partner but the first sub", d.players.filter((p) => p.status === "confirmed" && !p.partnerId).length === d.players.filter((p) => p.status === "confirmed").length % 2);

// --- The night ------------------------------------------------------------------
await button(org.page, "Start session").first().click();
await org.page.getByTestId("court-board").waitFor();
await top(org.page, "court-board");
ok("it says when the finals are", /Finals in 7 rounds/.test(await org.page.getByTestId("until-finals").innerText()));
const score = (m, a) => org.api("POST", `/matches/${m.id}/score`, { scoreA: a, scoreB: 16 - a });
await org.api("POST", `${at}/rounds`, { force: true });
await org.page.reload();
await org.page.getByTestId("up-next").first().waitFor();
await top(org.page, "court-board");
await shot(org.page, "o4-courts");

// Someone in the next game is getting a yogurt: a player sitting out fills in, one tap after the name.
d = await get();
const nameOf = (x) => d.players.find((p) => p.id === x).name;
const sheet = org.page.getByRole("dialog");
{
  const m = d.rounds[1].matches[0];
  await button(org.page, "Switch players, next game, Court 1").click();
  await sheet.getByRole("button", { name: nameOf(m.a[0]), exact: true }).click();
  await sheet.getByTestId("suggested").waitFor();
  await shot(org.page, "o5-switch-next");
  const fills = (await sheet.getByTestId("suggested").getByRole("button", { name: / plays with / }).innerText()).trim();
  if (await sheet.getByRole("button", { name: "Just this game" }).count()) await sheet.getByRole("button", { name: "Just this game" }).click();
  await sheet.getByRole("button", { name: / plays with / }).click();
  await sheet.waitFor({ state: "detached" });
  d = await get();
  const now = d.rounds[1].matches.find((x) => x.id === m.id);
  ok(`${fills} for one game`, now.a.includes(m.a[1]) && !now.a.includes(m.a[0]) && now.fillIns.length === 1, now);
  ok("and the one who left can come back", (await org.page.getByTestId("sitting-out").count()) === 1);
}
// The same button on the game being played: another team takes the court.
{
  const m = d.rounds[0].matches[1];
  await button(org.page, "Switch players, Court 2").click();
  await sheet.getByRole("button", { name: nameOf(m.b[0]), exact: true }).click();
  await sheet.getByTestId("suggested").waitFor();
  await shot(org.page, "o6-switch-now");
  await sheet.getByRole("button", { name: / \+ .*Free now/ }).first().click();
  await sheet.getByRole("button", { name: /^Put .* on$/ }).click();
  await sheet.waitFor({ state: "detached" });
  d = await get();
  const now = d.rounds[0].matches.find((x) => x.id === m.id);
  ok("another team takes the court", !m.b.some((x) => now.b.includes(x)), now);
}

for (let r = 1; r <= 8; r++) {
  d = await get();
  for (const [i, m] of d.rounds.find((x) => x.number === r).matches.entries()) await score(m, 5 + ((r * 3 + i * 4) % 8));
  if (r === 5) {
    await org.page.reload();
    await org.page.getByTestId("team-table").waitFor();
    await top(org.page, "team-table");
    await shot(org.page, "o7-table");
    await dana.page.goto(`${BASE}/app${at}`);
    await dana.page.getByTestId("team-table").waitFor();
    await shot(dana.page, "p13-live", true);
  }
}
await org.page.reload();
await button(org.page, "Start the semifinals").click();
const finals = org.page.getByTestId("finals");
await finals.waitFor();
await top(org.page, "finals");
await shot(org.page, "o8-semifinals");
await button(org.page, "Enter score, semifinal 1").click();
await sheet.getByText("Level at 8. One more point decides it.").waitFor();
await shot(org.page, "o9-tie");
await sheet.getByRole("button", { name: /9–8$/ }).first().click();
await title(org.page, "One semifinal to go").waitFor();
await shot(org.page, "o10-one-to-go");
await button(org.page, "Next game, Court 3").click();
d = await get();
await score(d.finalsRounds[0].matches[1], 10);
await title(org.page, "The final is on").waitFor();
await shot(org.page, "o11-final");
// Someone in the final is hurt: a player steps in, and no other team is offered.
await button(org.page, "Switch players, the final").click();
d = await get();
await sheet.getByRole("button", { name: nameOf(d.finalsRounds[1].matches[0].a[0]), exact: true }).click();
await sheet.getByRole("heading", { name: /^Who plays with/ }).waitFor();
ok("no other team can take a place in the final", (await sheet.getByText("Another team takes the court").count()) === 0);
await button(sheet, "Close").click();
await score(d.finalsRounds[1].matches[0], 10);
await score(d.finalsRounds[1].matches[1], 7);
await org.page.reload();
await button(org.page, "Finish the night").click();
await org.page.getByRole("button", { name: "Finish the night" }).last().click();
await org.page.getByTestId("final-places").waitFor();
await org.page.evaluate(() => window.scrollTo(0, 0));
await shot(org.page, "o12-results", true);
await dana.page.goto(invite);
await dana.page.getByTestId("final-places").waitFor();
await shot(dana.page, "p14-results", true);

await browser.close();
