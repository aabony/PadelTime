import { and, eq, inArray } from "drizzle-orm";
import { autoPair } from "../../shared/formats/teams";
import { normalizeLevel } from "../../shared/levels";
import { teamKeyOf } from "../../shared/standings";
import { isIn, matchDeadline, partnerIn, singles } from "../../shared/teamNight";
import { shortName } from "../../shared/crowd";
import type { Env } from "../env";
import { gameSessions, sessionPlayers } from "../db/schema";
import { loadPlayers } from "./detail";
import type { DB, SessionRow } from "./detail";
import { emailAboutNight } from "./nightEmails";
import type { NightEmailKind } from "./nightEmails";
import { now } from "./util";
import { timeZoneOf } from "./whatsapp";

// Team nights: every change to who plays with whom goes through here, so the
// two rows of a team always point at each other and nothing half-done is left.

export type RosterRow = typeof sessionPlayers.$inferSelect;
type Changes = Partial<typeof sessionPlayers.$inferInsert>;

export const loadRoster = async (db: DB, sessionId: string): Promise<RosterRow[]> =>
  (await db.select().from(sessionPlayers).where(eq(sessionPlayers.sessionId, sessionId))).sort((a, b) => a.joinedAt - b.joinedAt);

/** Apply changes to several rows at once, all or nothing. */
async function save(db: DB, changes: Map<string, Changes>): Promise<void> {
  const updates = [...changes].filter(([, set]) => Object.keys(set).length > 0).map(([id, set]) => db.update(sessionPlayers).set(set).where(eq(sessionPlayers.id, id)));
  if (updates.length > 0) await db.batch(updates as [(typeof updates)[number], ...(typeof updates)[number][]]);
}

/** Collects changes per row, later ones on top. */
function collector() {
  const changes = new Map<string, Changes>();
  return { changes, set: (id: string, set: Changes) => changes.set(id, { ...changes.get(id), ...set }) };
}

const firstOf = (name: string) => name.split(" ")[0] || name;

/**
 * Make these pairs teams. Whoever they were with before is alone again, requests
 * to and from them are settled, and a player whose partner was replaced or left
 * brings the team's points along. Returns who had asked one of them in vain.
 */
export async function makeTeams(db: DB, roster: RosterRow[], pairs: [string, string][], names: Map<string, string> = new Map()): Promise<{ declined: string[] }> {
  const { changes, set } = collector();
  const byId = new Map(roster.map((p) => [p.id, p]));
  const taken = new Set(pairs.flat());
  for (const [a, b] of pairs) {
    const [x, y] = [byId.get(a), byId.get(b)];
    if (!x || !y) continue;
    for (const p of [x, y]) {
      const old = p.partnerId ? byId.get(p.partnerId) : undefined;
      if (old && old.id !== a && old.id !== b && old.partnerId === p.id) set(old.id, { partnerId: null, teamKey: null });
    }
    // Same two again: nothing to carry. One of them alone from a team that has played: the team goes on.
    const same = x.partnerId === y.id && y.partnerId === x.id;
    const carried = [x, y].filter((p) => p.teamKey && !partnerIn(roster, p));
    const teamKey = same ? x.teamKey : carried.length === 1 ? carried[0].teamKey : null;
    const clean = { askedId: null, partnerNews: null, matchMe: false, sub: false, teamKey };
    set(a, { ...clean, partnerId: b });
    set(b, { ...clean, partnerId: a });
  }
  const declined: string[] = [];
  for (const p of roster) {
    if (!p.askedId || taken.has(p.id) || !taken.has(p.askedId)) continue;
    declined.push(p.id);
    set(p.id, { askedId: null, partnerNews: `declined|${firstOf(names.get(p.askedId) ?? "")}` });
  }
  await save(db, changes);
  return { declined };
}

/**
 * These players are out of their teams (they left, or want someone else). Before
 * the night their partner is told; once games have been played (`keep`), a partner
 * left behind keeps the team's points for whoever steps in.
 */
export async function leaveTeams(db: DB, roster: RosterRow[], ids: string[], opts: { keep?: boolean; quiet?: boolean; names?: Map<string, string> } = {}): Promise<{ left: string[]; asking: string[] }> {
  const { changes, set } = collector();
  const left: string[] = [];
  for (const id of ids) {
    const p = roster.find((x) => x.id === id);
    if (!p) continue;
    set(id, { partnerId: null, askedId: null, matchMe: false, soloOk: false, sub: false, teamKey: null });
    const q = p.partnerId ? roster.find((x) => x.id === p.partnerId && x.partnerId === p.id) : undefined;
    if (q && !ids.includes(q.id)) {
      set(q.id, { partnerId: null, soloOk: false, teamKey: opts.keep ? teamKeyOf(p, q) : null, partnerNews: opts.keep || opts.quiet ? null : `left|${firstOf(opts.names?.get(id) ?? "")}` });
      left.push(q.id);
    }
  }
  const asking = roster.filter((p) => p.askedId && ids.includes(p.askedId) && !ids.includes(p.id)).map((p) => p.id);
  for (const id of asking) set(id, { askedId: null, partnerNews: `declined|${firstOf(opts.names?.get(roster.find((p) => p.id === id)!.askedId!) ?? "")}` });
  await save(db, changes);
  return { left, asking };
}

/**
 * Give everyone who's still alone a partner: stronger with newer, so teams come
 * out even. With an odd number, the last to join is the first sub.
 */
export async function matchSingles(db: DB, session: SessionRow, roster: RosterRow[], only: (p: RosterRow) => boolean = () => true): Promise<{ pairs: [string, string][]; sub: string | null; newSub: boolean }> {
  const alone = singles(roster).filter(only);
  const levels: Record<string, number> = {};
  const genders: Record<string, "woman" | "man"> = {};
  for (const p of alone) {
    const level = normalizeLevel(p.level);
    if (level != null) levels[p.id] = level;
    if (p.gender === "woman" || p.gender === "man") genders[p.id] = p.gender;
  }
  const pairs = autoPair(alone.map((p) => p.id), { levels, groupByLevel: false, genders, mixedPairs: session.mixedPairs, rng: Math.random });
  if (pairs.length > 0) await makeTeams(db, roster, pairs);
  const paired = new Set(pairs.flat());
  const rest = alone.filter((p) => !paired.has(p.id));
  const spare = rest[rest.length - 1];
  if (spare) await db.update(sessionPlayers).set({ sub: true, askedId: null, partnerNews: null }).where(eq(sessionPlayers.id, spare.id));
  return { pairs, sub: spare?.id ?? null, newSub: !!spare && !spare.sub };
}

/** Email players something about their partner; `other` is who it's about, by player. */
export async function emailPartners(env: Env, db: DB, sessionId: string, kind: NightEmailKind, ids: string[], other: (id: string) => string | undefined = () => undefined): Promise<void> {
  if (ids.length === 0) return;
  const names = new Map((await loadPlayers(db, sessionId)).map((p) => [p.id, shortName(p.name)]));
  await emailAboutNight(env, db, sessionId, kind, ids, fetch, new Map(ids.map((id) => [id, names.get(other(id) ?? "") ?? ""])));
}

/** Match everyone who's alone, and tell them who they play with. */
export async function matchAndTell(env: Env, db: DB, session: SessionRow, background: (work: Promise<unknown>) => void): Promise<number> {
  const { pairs, sub, newSub } = await matchSingles(db, session, await loadRoster(db, session.id));
  const partner = new Map(pairs.flatMap(([a, b]) => [[a, b], [b, a]] as [string, string][]));
  background(emailPartners(env, db, session.id, "partner_matched", [...partner.keys()], (id) => partner.get(id)));
  if (sub && newSub) background(emailPartners(env, db, session.id, "first_sub", [sub]));
  return pairs.length;
}

/** Noon on the day: whoever is still alone gets a partner. Runs with the reminders, every 15 minutes. */
export async function matchDueNights(env: Env, db: DB): Promise<number> {
  const nights = await db
    .select()
    .from(gameSessions)
    .where(and(eq(gameSessions.fixedTeams, true), inArray(gameSessions.status, ["open", "checkin"])));
  const at = now();
  let teams = 0;
  for (const s of nights) {
    const by = matchDeadline(s.startsAt, timeZoneOf(env));
    if (by == null || at < by || at > s.startsAt!) continue;
    const alone = singles(await loadRoster(db, s.id));
    if (alone.length === 0 || (alone.length === 1 && alone[0].sub)) continue;
    const work: Promise<unknown>[] = [];
    teams += await matchAndTell(env, db, s, (w) => work.push(w));
    await Promise.all(work);
  }
  return teams;
}

/** The team each side of a game plays for, when it isn't simply its two players. */
export function carriedKey(roster: Pick<RosterRow, "id" | "teamKey">[], side: readonly [string, string]): string | null {
  const [a, b] = side.map((id) => roster.find((p) => p.id === id)?.teamKey ?? null);
  return a && a === b ? a : null;
}

export { isIn };
