// A team night, end to end against a running `wrangler dev` on :8787: finding a
// partner, the odd one out, subs, the ladder, the finals and the results.
// Run with: node test/e2e-teams.mjs [screenshot-dir]
import { BASE, browser, ok, run, signIn } from "./helpers/phones.mjs";

const SHOTS = process.argv[2] ?? null;

const org = await signIn("Andrew Test", `org${run}@admin.test`);
const [dana, eli, maya, josh] = await Promise.all([["Dana Levi", "dana"], ["Eli Roth", "eli"], ["Maya Stein", "maya"], ["Josh Katz", "josh"]].map(([n, e], i) => signIn(n, `${e}${run}@test.com`, 1 + (i % 4))));

const thursday = Date.now() + 3 * 24 * 3600e3;
const newNight = async (extra = {}) => {
  const { body } = await org.api("POST", "/sessions", {
    name: "Thursday Team Padel", venue: "Real Padel", startsAt: thursday, durationMin: 120, courts: 3, maxPlayers: 32, pointsPerMatch: 16,
    format: "mexicano", groupByLevel: true, fixedTeams: true, teamFinals: 4, priceCents: 3600, priceWomenCents: 3600, ...extra,
  });
  const at = `/sessions/${body.id}`;
  await org.api("POST", `${at}/status`, { action: "open" });
  const code = (await org.api("GET", at)).body.inviteCode;
  return { at, code, get: async () => (await org.api("GET", at)).body, info: async (who, withCode) => (await who.api("GET", `/join/${code}${withCode ? `?with=${withCode}` : ""}`)).body };
};

// --- Finding a partner --------------------------------------------------------
{
  const n = await newNight({ maxPlayers: 4 });
  const partner = (who, action, extra = {}) => who.api("POST", `${n.at}/partner`, { action, ...extra });
  await dana.api("POST", `/join/${n.code}`, {});
  await eli.api("POST", `/join/${n.code}`, {});
  let t = (await n.info(dana)).team;
  ok("others without a partner are listed", t.me.looking.length === 1 && t.me.looking[0].name === "Eli R.", t.me);
  ok("no levels on that list", !JSON.stringify(t).includes("level"));
  await partner(dana, "ask", { playerId: t.me.looking[0].id });
  t = (await n.info(eli)).team;
  ok("they see who asked", t.me.askedMe[0]?.name === "Dana L.");
  ok("nothing is set until yes", !t.me.partner && (await n.get()).players.every((p) => !p.partnerId));
  await partner(eli, "no", { playerId: t.me.askedMe[0].id });
  ok("a no is told gently", (await n.info(dana)).team.me.news?.kind === "declined");
  await partner(dana, "ask", { playerId: (await n.info(dana)).team.me.looking[0].id });
  await partner(eli, "yes", { playerId: t.me.askedMe[0].id });
  ok("a yes makes the team", (await n.info(dana)).team.me.partner?.name === "Eli R.");

  // Dana leaves: Eli keeps the spot and hears it; then the partner link.
  await dana.api("POST", `${n.at}/leave`, {});
  const eliAlone = (await n.info(eli)).team.me;
  ok("a partner who leaves is news", eliAlone.news?.kind === "left" && eliAlone.news.name === "Dana" && !eliAlone.partner, eliAlone);
  ok("the link says who's asking", (await n.info(maya, eliAlone.code)).team.invite?.name === "Eli");
  await maya.api("POST", `/join/${n.code}`, { with: eliAlone.code });
  ok("signing up with the link makes the team", (await n.info(maya)).team.me.partner?.name === "Eli R.");
  ok("a used link is closed", (await n.info(josh, eliAlone.code)).team.invite?.open === false);

  // Full: a pair waits together, and goes in together.
  for (const guestName of ["Gil", "Hal"]) await org.api("POST", `${n.at}/players`, { guestName });
  await dana.api("POST", `/join/${n.code}`, {});
  await josh.api("POST", `/join/${n.code}`, { with: (await n.info(dana)).team.me.code });
  ok("a pair is one place in line", (await n.info(josh)).team.me.place === 1 && (await n.info(josh)).myStatus === "waitlist");
  const ids = Object.fromEntries((await n.get()).players.map((p) => [p.name.split(" ")[0], p.id]));
  await org.api("PATCH", `${n.at}/players/${ids.Gil}`, { action: "drop" });
  ok("one open spot doesn't split them", (await n.info(josh)).myStatus === "waitlist");
  await org.api("PATCH", `${n.at}/players/${ids.Hal}`, { action: "drop" });
  ok("two open spots: in together", (await n.info(josh)).myStatus === "confirmed" && (await n.info(dana)).myStatus === "confirmed");
}

// --- A full night: 31 people and a sub -----------------------------------------
{
  const n = await newNight();
  await dana.api("POST", `/join/${n.code}`, {});
  const firsts = "Adam,Yael,Ben,Shira,Leah,Sam,Gabe,Rina,Eli,Tamar,Omer,Tali,Zev,Lior,Ari,Naomi,Jake,Orly,Dov,Michal,Noa,Ron,Gil,Hila,Ido,Maya,Avi,Dina,Uri".split(",");
  for (const [i, f] of firsts.entries()) await org.api("POST", `${n.at}/players`, { guestName: `${f} ${"KLMRSTB"[i % 7]}ohen` });
  await josh.api("POST", `/join/${n.code}`, {});
  let d = await n.get();
  for (const [i, p] of d.players.entries()) await org.api("PATCH", `${n.at}/players/${p.id}`, { action: "set_level", level: 1 + (i % 4) });
  const matched = await org.api("POST", `${n.at}/teams/match`, {});
  d = await n.get();
  const joshRow = d.players.find((p) => p.name === "Josh Katz");
  const level = (p) => p.level;
  const sums = d.players.filter((p) => p.partnerId && p.id < p.partnerId).map((p) => level(p) + level(d.players.find((q) => q.id === p.partnerId)));
  ok("31 people: 15 even teams", matched.body.teams === 15 && Math.max(...sums) - Math.min(...sums) <= 2, sums);
  ok("the last to join is first sub, and owes nothing", joshRow.sub && !joshRow.partnerId && (await n.info(josh)).myPaymentStatus == null, joshRow);
  if (SHOTS) (await org.page.goto(`${BASE}/app${n.at}`)), await org.page.waitForTimeout(800), await org.page.screenshot({ path: `${SHOTS}/o1-before.png`, fullPage: true });

  const started = await org.api("POST", `${n.at}/status`, { action: "start" });
  ok("it starts", started.status === 200, started.body);
  d = await n.get();
  ok("eight rounds, then finals", d.ladderRounds === 8 && d.rounds[0].matches.length === 3, d.ladderRounds);
  const name = (id) => d.players.find((p) => p.id === id).name;

  // Sam's place in the first game goes to the sub for the rest of the night.
  const game = d.rounds[0].matches[0];
  const [gone, mate] = game.a;
  const teamKey = [...game.a].sort().join("|");
  const subbed = await org.api("POST", `${n.at}/sub`, { roundId: d.rounds[0].id, out: gone, in: joshRow.id, rest: true });
  d = await n.get();
  const now = d.rounds[0].matches.find((m) => m.id === game.id);
  ok("the sub plays with the partner left behind", subbed.status === 200 && now.a.includes(joshRow.id) && now.a.includes(mate) && !now.a.includes(gone), subbed.body);
  ok("and pays like anyone who plays", (await n.info(josh)).myPaymentStatus === "unpaid");

  // Play the ladder; in round 3 someone fills in for one game.
  let filled = null;
  const score = async (m, a = 4 + Math.floor(Math.random() * 9)) => org.api("POST", `/matches/${m.id}/score`, { scoreA: a, scoreB: 16 - a });
  for (let r = 1; r <= 8; r++) {
    d = await n.get();
    const round = d.rounds.find((x) => x.number === r);
    if (r === 3) {
      const m = round.matches[1];
      const filler = d.players.find((p) => p.status === "checked_in" && round.byes.includes(p.id) && p.partnerId);
      const res = await org.api("POST", `${n.at}/sub`, { roundId: round.id, out: m.b[0], in: filler.id });
      filled = { filler: filler.id, out: m.b[0], key: [...m.b].sort().join("|"), id: m.id, had: d.teamStandings.find((t) => t.members.includes(filler.id)).played };
      ok("someone sitting out fills in", res.status === 200, res.body);
    }
    d = await n.get();
    for (const m of d.rounds.find((x) => x.number === r).matches) await score(m);
    if (r === 3) {
      d = await n.get();
      ok("filling in counts for the team, not for them", d.teamStandings.find((t) => t.playerId === filled.key)?.played >= 1 && d.teamStandings.find((t) => t.members.includes(filled.filler)).played === filled.had, filled);
    }
  }
  d = await n.get();
  ok("the ladder stops after round 8", d.rounds.length === 8 && !d.finals, d.rounds.length);
  const table = d.teamStandings;
  const row = table.find((t) => t.playerId === teamKey);
  ok("the team with a sub is one row and says so", !!row && row.members.includes(joshRow.id) && /sub: Josh/.test(row.subNote ?? ""), row);
  const games = table.map((t) => t.played);
  ok("every team played 3 or 4 games", table.length === 15 && Math.min(...games) >= 3 && Math.max(...games) <= 4, games);
  const doubles = d.rounds.some((r) => new Set(r.matches.flatMap((m) => [...m.a, ...m.b])).size !== r.matches.length * 4);
  ok("nobody is on two courts at once", !doubles);
  const perGame = table.filter((t) => t.ranked).map((t) => t.points / t.played);
  ok("the table goes by points a game", perGame.every((x, i) => i === 0 || x <= perGame[i - 1] + 1e-9));
  if (SHOTS) (await org.page.goto(`${BASE}/app${n.at}`)), await org.page.waitForTimeout(800), await org.page.screenshot({ path: `${SHOTS}/o4-ladder-done.png`, fullPage: true });

  // Finals.
  const fin = await org.api("POST", `${n.at}/status`, { action: "finals_on" });
  d = await n.get();
  const keyOf = (m, s) => m[s === "a" ? "teamA" : "teamB"] ?? [...m[s]].sort().join("|");
  const [s1, s2] = d.finalsRounds[0].matches;
  ok("semifinals: 1 v 4 and 2 v 3", fin.status === 200 && keyOf(s1, "a") === table[0].playerId && keyOf(s1, "b") === table[3].playerId && keyOf(s2, "a") === table[1].playerId && keyOf(s2, "b") === table[2].playerId, fin.body);
  ok("the other court plays for fun", d.funRounds.length === 1 && d.funRounds[0].matches[0].court === 3);
  ok("a finals game can't end level", (await score(s1, 8)).status === 400);
  ok("one more point settles it", (await org.api("POST", `/matches/${s1.id}/score`, { scoreA: 9, scoreB: 8 })).status === 200);
  await score(s2, 10);
  await org.api("POST", `/matches/${s2.id}/score`, { scoreA: 6, scoreB: 10 });
  d = await n.get();
  const [final, third] = d.finalsRounds[1].matches;
  ok("the final is on, and a corrected semifinal changes who's in it", keyOf(final, "a") === table[0].playerId && keyOf(final, "b") === table[2].playerId && keyOf(third, "b") === table[1].playerId);
  ok("next game for fun", (await org.api("POST", `${n.at}/finals/next`, { court: 3 })).status === 200 && (await n.get()).funRounds.length === 2);
  if (SHOTS) (await org.page.reload()), await org.page.waitForTimeout(800), await org.page.screenshot({ path: `${SHOTS}/o5-finals.png`, fullPage: true });
  await score(final, 6);
  await score(third, 12);
  d = await n.get();
  ok("places come from the finals", d.finalPlaces?.map((p) => p.key).join() === [table[2], table[0], table[3].playerId === keyOf(third, "a") ? table[3] : table[1], table[3].playerId === keyOf(third, "a") ? table[1] : table[3]].map((t) => t.playerId).join(), d.finalPlaces);
  await org.api("POST", `${n.at}/status`, { action: "complete" });
  d = await n.get();
  ok("the winner of the final tops the table", d.teamStandings[0].playerId === table[2].playerId);
  const results = (await josh.api("GET", `/results/${n.code}`)).body;
  ok("and the results", results.teamStandings[0].playerId === table[2].playerId && results.finalPlaces.length === 4);
}

await browser.close();
