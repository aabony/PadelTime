import { courtLabel, fitCourtLabels, parseCourtLabels } from "../../shared/courts";
import { ownPhoto } from "../../shared/photo";
import { pageNames, pagePath } from "../../shared/playerPage";
import { normalizeLevel } from "../../shared/levels";
import { dropOn, normalizeDropAfter } from "../../shared/drop";
import { normalizeNewbieCap } from "../../shared/newbieCap";
import { and, eq, inArray } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "../db/schema";
import { gameSessions, groupMembers, groups, matches, rounds, sessionPlayers, user } from "../db/schema";
import { buildHistory, creditAbsences } from "../../shared/history";
import { poolRounds, poolsActive } from "../../shared/formats/pools";
import { allNudges } from "../../shared/nudges";
import { BEGINNER_TRACK_BASE, beginnerCourtOf, coachedActive } from "../../shared/formats/pools";
import { computeStandings } from "../../shared/standings";
import { FINALS_TRACK_BASE, FUN_TRACK_BASE, normalizeTeamFinals } from "../../shared/teamNight";
import { ladderLength, teamTable } from "./finals";
import { stillOwes } from "./payments";
import type {
  MatchRow,
  MatchStatus,
  PlayerRow,
  PlayerStatus,
  RoundRow,
  SessionDetail,
  SessionStatus,
  StandingRow,
  FormatKey,
} from "../../shared/types";

export type DB = DrizzleD1Database<typeof schema>;
export type SessionRow = typeof gameSessions.$inferSelect;

export async function loadSession(
  db: DB,
  id: string,
): Promise<{ session: SessionRow; groupName: string; groupIsPersonal: boolean } | null> {
  const rows = await db
    .select({ session: gameSessions, groupName: groups.name, groupIsPersonal: groups.isPersonal })
    .from(gameSessions)
    .innerJoin(groups, eq(gameSessions.groupId, groups.id))
    .where(eq(gameSessions.id, id))
    .limit(1);
  return rows[0] ?? null;
}

export async function loadSessionByCode(
  db: DB,
  code: string,
): Promise<{ session: SessionRow; groupName: string } | null> {
  const rows = await db
    .select({ session: gameSessions, groupName: groups.name })
    .from(gameSessions)
    .innerJoin(groups, eq(gameSessions.groupId, groups.id))
    .where(eq(gameSessions.inviteCode, code.toUpperCase()))
    .limit(1);
  return rows[0] ?? null;
}

export async function isGroupOrganizer(db: DB, groupId: string, userId: string): Promise<boolean> {
  const [g] = await db.select().from(groups).where(eq(groups.id, groupId)).limit(1);
  if (!g) return false;
  if (g.ownerId === userId) return true;
  const [m] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return m?.role === "organizer";
}

export async function isGroupMember(db: DB, groupId: string, userId: string): Promise<boolean> {
  const [m] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return !!m;
}

// D1 binds at most 100 parameters per statement: id lists go in chunks.
const chunksOf = <T>(xs: T[], size = 90): T[][] => Array.from({ length: Math.ceil(xs.length / size) }, (_, i) => xs.slice(i * size, (i + 1) * size));

export async function loadPlayers(db: DB, sessionId: string): Promise<PlayerRow[]> {
  return (await loadPlayersFor(db, [sessionId])).get(sessionId) ?? [];
}

/** Rosters of several sessions in a few queries, each in roster order (who joined first). */
export async function loadPlayersFor(db: DB, sessionIds: string[]): Promise<Map<string, PlayerRow[]>> {
  const out = new Map<string, PlayerRow[]>(sessionIds.map((id) => [id, []]));
  for (const ids of chunksOf(sessionIds)) {
    const rows = await db
      .select({ sp: sessionPlayers, userName: user.name, playtomicLevel: user.playtomicLevel, phone: user.phone, image: user.image, pageCode: user.pageCode, firstName: user.firstName, lastName: user.lastName })
      .from(sessionPlayers)
      .leftJoin(user, eq(sessionPlayers.userId, user.id))
      .where(inArray(sessionPlayers.sessionId, ids));
    for (const { sp, userName, playtomicLevel, phone, image, ...page } of rows) {
      out.get(sp.sessionId)?.push({
        id: sp.id,
        name: userName ?? sp.guestName ?? "Player",
        userId: sp.userId,
        isGuest: !sp.userId,
        status: sp.status as PlayerStatus,
        byes: 0, // filled in after rounds load
        checkedInAt: sp.checkedInAt,
        joinedAt: sp.joinedAt,
        gender: (sp.gender as PlayerRow["gender"]) ?? null,
        level: normalizeLevel(sp.level),
        partnerId: sp.partnerId ?? null,
        askedId: sp.askedId ?? null,
        sub: !!sp.sub,
        teamKey: sp.teamKey ?? null,
        newbie: !!sp.newbie,
        awayRound: sp.awayRound ?? null,
        playtomicLevel: playtomicLevel ?? null,
        phone: phone ?? null,
        photo: ownPhoto(image),
        page: page.pageCode ? pagePath(pageNames({ ...page, name: userName ?? "" }).first, page.pageCode) : null,
      });
    }
  }
  for (const players of out.values()) players.sort((a, b) => a.joinedAt - b.joinedAt);
  return out;
}

/** The tournament's rounds (not the beginner court's own games — see loadTracks). */
export async function loadRounds(db: DB, sessionId: string): Promise<RoundRow[]> {
  return (await loadRoundsFor(db, [sessionId])).get(sessionId) ?? [];
}

export interface Tracks {
  /** The tournament's rounds. */
  main: RoundRow[];
  /** The beginner court's own games, numbered 1, 2, 3… */
  beginner: RoundRow[];
  /** Team nights: the finals, and the games for fun next to them, each numbered 1, 2, 3… */
  finals: RoundRow[];
  fun: RoundRow[];
}

/** A session's rounds by track: the tournament's rounds, and the beginner court's own games. */
export async function loadTracks(db: DB, sessionId: string): Promise<Tracks> {
  return (await loadTracksFor(db, [sessionId])).get(sessionId) ?? { main: [], beginner: [], finals: [], fun: [] };
}

export async function loadTracksFor(db: DB, sessionIds: string[]): Promise<Map<string, Tracks>> {
  const all = await loadAllRoundsFor(db, sessionIds);
  return new Map(
    sessionIds.map((id) => {
      const rows = all.get(id) ?? [];
      return [
        id,
        {
          main: rows.filter((r) => r.track == null || r.track === "main"),
          beginner: rows.filter((r) => r.track === "beginner").map((r) => ({ ...r, number: r.number - BEGINNER_TRACK_BASE })),
          finals: rows.filter((r) => r.track === "finals").map((r) => ({ ...r, number: r.number - FINALS_TRACK_BASE })),
          fun: rows.filter((r) => r.track === "fun").map((r) => ({ ...r, number: r.number - FUN_TRACK_BASE })),
        },
      ];
    }),
  );
}

/** The tournament's rounds (with their matches) of several sessions in a few queries. */
export async function loadRoundsFor(db: DB, sessionIds: string[]): Promise<Map<string, RoundRow[]>> {
  const tracks = await loadTracksFor(db, sessionIds);
  return new Map(sessionIds.map((id) => [id, tracks.get(id)?.main ?? []]));
}

/** Every round of several sessions, both tracks, in stored order (beginner games after the main rounds). */
async function loadAllRoundsFor(db: DB, sessionIds: string[]): Promise<Map<string, RoundRow[]>> {
  const out = new Map<string, RoundRow[]>(sessionIds.map((id) => [id, []]));
  for (const ids of chunksOf(sessionIds)) {
    const roundRows = await db.select().from(rounds).where(inArray(rounds.sessionId, ids)).orderBy(rounds.number);
    if (roundRows.length === 0) continue;
    const matchRows = await db.select().from(matches).where(inArray(matches.sessionId, ids));
    const byRound = new Map<string, typeof matchRows>();
    for (const m of matchRows) byRound.set(m.roundId, [...(byRound.get(m.roundId) ?? []), m]);
    for (const r of roundRows) {
      const ms: MatchRow[] = (byRound.get(r.id) ?? [])
        .sort((a, b) => a.court - b.court)
        .map((m) => ({
          id: m.id,
          roundId: m.roundId,
          court: m.court,
          a: [m.a1, m.a2],
          b: [m.b1, m.b2],
          scoreA: m.scoreA,
          scoreB: m.scoreB,
          status: m.status as MatchStatus,
          submittedBy: m.submittedBy,
          confirmedAt: m.confirmedAt ?? null,
          ...(m.teamA ? { teamA: m.teamA } : {}),
          ...(m.teamB ? { teamB: m.teamB } : {}),
          ...(m.fillIn ? { fillIns: m.fillIn.split(",") } : {}),
        }));
      let byes: string[] = [];
      try {
        byes = JSON.parse(r.byesJson);
      } catch {
        byes = [];
      }
      out.get(r.sessionId)?.push({
        id: r.id,
        number: r.number,
        createdAt: r.createdAt,
        byes,
        matches: ms,
        complete: ms.length > 0 && ms.every((m) => m.status === "confirmed" || m.status === "skipped"),
        track: (["main", "beginner", "finals", "fun"] as const).find((t) => t === r.track) ?? null,
      });
    }
  }
  return out;
}

/** Whether the night keeps two tables: the beginner court's and the ladder's. */
export function splitTables(session: Pick<SessionRow, "beginnerCourt" | "fixedTeams" | "courts">, players: Pick<PlayerRow, "newbie">[]): boolean {
  return session.beginnerCourt && !session.fixedTeams && session.courts >= 2 && players.some((p) => p.newbie);
}

/** Whether a session's beginner court is a coached court tonight (newbies train there, out of the draw). */
export function isCoached(session: Pick<SessionRow, "beginnerCourt" | "beginnerCourtCoached" | "fixedTeams" | "courts">): boolean {
  return coachedActive({ beginnerCourt: session.beginnerCourt, coached: session.beginnerCourtCoached, fixedTeams: session.fixedTeams, courts: session.courts });
}

/**
 * The beginner court's table to show: on a coached court nobody plays games,
 * so there's no table unless games were played there earlier in the night.
 */
export function beginnerTable(coached: boolean, table: StandingRow[] | undefined): StandingRow[] | undefined {
  return coached && !table?.some((r) => r.played > 0) ? undefined : table;
}

/**
 * The two tables, from every round of both tracks: the ladder's from the main
 * rounds, the beginner court's from its own games — each for the players
 * currently in that pool. A newbie who also has ladder games (played before
 * they were tagged, or while the beginner court wasn't running) keeps their
 * line on the ladder too, so no result disappears.
 */
export function poolStandings(
  players: PlayerRow[],
  allRounds: RoundRow[],
  beginnerCourt: number,
): { ladder: StandingRow[]; beginner: StandingRow[] } {
  const ladderRounds = poolRounds(allRounds, "ladder", beginnerCourt);
  const playedLadder = new Set(
    ladderRounds.flatMap((r) => r.matches.filter((m) => m.status === "confirmed").flatMap((m) => [...m.a, ...m.b])),
  );
  return {
    ladder: computeStandings(players.filter((p) => !p.newbie || playedLadder.has(p.id)), ladderRounds),
    beginner: computeStandings(players.filter((p) => p.newbie), poolRounds(allRounds, "beginner", beginnerCourt)),
  };
}

export function computeWarnings(
  players: PlayerRow[],
  allRounds: RoundRow[],
  fixedTeams = false,
  labels: string[] = [],
  pools = false,
  /** Coached court: the newbies are with the coach, not in the rotation, so their sit-outs aren't compared. */
  coached = false,
  /** Finals, or the drop has started: the table decides who sits, so uneven sit-outs are the point, not a problem. */
  finals = false,
): string[] {
  // Things to act on first; partner repeats (often unavoidable) fill whatever room is left.
  const warnings: string[] = [];
  const repeats: string[] = [];
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? "?";
  const history = buildHistory(allRounds);

  const latest = allRounds[allRounds.length - 1];
  // Dealt ahead: a court of the round before can still be finishing.
  const finishing = allRounds[allRounds.length - 2];
  for (const m of finishing && !finishing.complete ? finishing.matches : []) {
    if (m.status === "disputed") warnings.push(`Round ${finishing.number}, Court ${courtLabel(labels, m.court)} score is disputed.`);
  }
  if (latest) {
    for (const m of latest.matches) {
      if (m.status === "disputed") warnings.push(`Court ${courtLabel(labels, m.court)} score is disputed.`);
    }
    const confirmed = latest.matches.filter((m) => m.status === "confirmed").length;
    if (confirmed > 0 && confirmed < latest.matches.length) {
      for (const m of latest.matches) {
        if (m.status === "pending") warnings.push(`Court ${courtLabel(labels, m.court)} score hasn't been submitted.`);
      }
    }
  }

  const activeIds = players.filter((p) => p.status === "checked_in").map((p) => p.id);
  // Fixed teams: players who can't play (no partner here) are warned about by
  // name, and left out of the sit-out comparison below — it's not the rotation.
  const benched = new Set<string>();
  if (fixedTeams) {
    const here = new Set(activeIds);
    const byId = new Map(players.map((p) => [p.id, p]));
    const partnerOf = (id: string) => {
      const partner = byId.get(byId.get(id)?.partnerId ?? "");
      return partner && partner.partnerId === id && partner.status !== "dropped" ? partner : undefined;
    };
    for (const id of activeIds) {
      const partner = partnerOf(id);
      if (partner && !here.has(partner.id)) {
        benched.add(id);
        warnings.push(`${nameOf(id)}'s partner ${partner.name} isn't checked in — ${nameOf(id)} sits out until they are, or pair ${nameOf(id)} with someone else.`);
      }
    }
    const singles = activeIds.filter((id) => !partnerOf(id));
    if (singles.length % 2 === 1 && allRounds.length > 0) {
      if (singles.length === 1) benched.add(singles[0]);
      warnings.push(
        singles.length === 1
          ? `${nameOf(singles[0])} has no partner (odd number) and sits out until someone joins or you re-pair.`
          : `An odd number of players have no partner — one sits out each round until someone joins.`,
      );
    }
  }

  const rotating = activeIds.filter((id) => !benched.has(id));
  // Beginner court: each pool rotates on its own, so fairness is judged within the pool.
  const newbie = new Set(players.filter((p) => p.newbie).map((p) => p.id));
  const groups = finals
    ? []
    : coached
      ? [rotating.filter((id) => !newbie.has(id))]
    : pools
      ? [rotating.filter((id) => newbie.has(id)), rotating.filter((id) => !newbie.has(id))]
      : [rotating];
  for (const group of groups) {
    if (group.length === 0 || allRounds.length === 0) continue;
    // Same accounting as the engine: rounds a late arrival missed count as their share of sit-outs.
    // Real gaps are whole rounds, so only a gap of 2+ is unfair (a late arrival's share is fractional).
    const fair = creditAbsences(buildHistory(allRounds), allRounds, activeIds);
    const byes = group.map((id) => fair.byeCounts[id] ?? 0);
    const maxB = Math.max(...byes);
    const minB = Math.min(...byes);
    if (maxB - minB >= 2) {
      const worst = group.find((id) => (fair.byeCounts[id] ?? 0) === maxB);
      if (worst) warnings.push(`${nameOf(worst)} has sat out ${Math.round(maxB)} rounds; others only ${Math.round(minB)}.`);
    }
  }

  for (const [key, count] of fixedTeams ? [] : Object.entries(history.partnerCounts)) {
    if (count > 1) {
      const [a, b] = key.split("|");
      repeats.push(`${nameOf(a)} & ${nameOf(b)} have partnered ${count} times.`);
    }
  }
  return [...warnings, ...repeats].slice(0, 6);
}

export async function buildDetail(
  db: DB,
  session: SessionRow,
  groupName: string,
  viewerUserId: string | null,
  groupIsPersonal = false,
  viewerIsAdmin = false,
  /** They run this night (canManage in routes/sessions.ts). */
  viewerManages = false,
): Promise<SessionDetail> {
  const players = await loadPlayers(db, session.id);
  const tracks = await loadTracks(db, session.id);
  const { main: roundRows, beginner: beginnerRounds } = tracks;
  const bothTracks = [...roundRows, ...beginnerRounds];

  for (const p of players) {
    p.byes = bothTracks.filter((r) => r.byes.includes(p.id)).length;
  }

  let myRole: SessionDetail["myRole"] = "none";
  let myPlayerId: string | null = null;
  if (viewerUserId) {
    const mine = players.find((p) => p.userId === viewerUserId);
    if (mine) {
      myRole = "player";
      myPlayerId = mine.id;
    }
    if (viewerManages) {
      myRole = "organizer";
    }
  }

  // Photos are for the night's own players and admins, as GET /photos/:id enforces; a crew member looking in sees initials.
  if (!viewerIsAdmin) {
    const onTheNight = players.some((p) => p.id === myPlayerId && p.status !== "dropped");
    for (const p of players) if (p.id !== myPlayerId && (!onTheNight || p.status === "dropped")) p.photo = null;
  }

  const split = splitTables(session, players);
  const coached = isCoached(session);
  const beginnerCourt = beginnerCourtOf(session);
  const tables = split ? poolStandings(players, bothTracks, beginnerCourt) : null;
  const standings = tables ? tables.ladder : computeStandings(players, roundRows);
  const counts = {
    confirmed: players.filter((p) => p.status === "confirmed").length,
    waitlist: players.filter((p) => p.status === "waitlist").length,
    checkedIn: players.filter((p) => p.status === "checked_in").length,
  };
  // The drop: once a round past the organizer's has been dealt, the table (not the rotation) decides who sits.
  const dropAfter = normalizeDropAfter(session.competitiveAfterRound);
  const dropStarted = session.competitiveSitouts && !session.fixedTeams && roundRows.some((r) => dropOn(dropAfter, r.number));
  // The beginner court is running its own games tonight (four newbies here among enough players).
  const pools =
    !coached &&
    poolsActive({
      beginnerCourt: session.beginnerCourt,
      fixedTeams: session.fixedTeams,
      courts: session.courts,
      eligible: counts.checkedIn,
      newbies: players.filter((p) => p.newbie && p.status === "checked_in").length,
    });

  const teams = session.fixedTeams ? teamTable(session, players, tracks) : null;
  if (teams && myRole === "organizer" && !["complete", "cancelled"].includes(session.status)) {
    const owing = await stillOwes(db, session, players);
    for (const p of players) p.owes = owing.has(p.id);
  }

  return {
    id: session.id,
    groupId: session.groupId,
    groupName,
    groupIsPersonal,
    name: session.name,
    venue: session.venue,
    startsAt: session.startsAt,
    durationMin: session.durationMin,
    status: session.status as SessionStatus,
    format: session.format as FormatKey,
    courts: session.courts,
    courtLabels: fitCourtLabels(parseCourtLabels(session.courtLabels ?? ""), session.courts),
    maxPlayers: session.maxPlayers,
    pointsPerMatch: session.pointsPerMatch,
    mixedPairs: session.mixedPairs,
    groupByLevel: session.groupByLevel,
    fixedTeams: session.fixedTeams,
    beginnerCourt: session.beginnerCourt,
    beginnerCourtNo: beginnerCourt,
    beginnerCourtCoached: session.beginnerCourtCoached,
    maxNewbies: normalizeNewbieCap(session.maxNewbies),
    coachedActive: coached,
    competitiveSitouts: session.competitiveSitouts,
    competitiveAfterRound: dropAfter,
    finals: session.finals,
    teamFinals: normalizeTeamFinals(session.teamFinals),
    ladderRounds: ladderLength(session),
    finalsRounds: tracks.finals,
    funRounds: tracks.fun,
    finalPlaces: teams?.places ?? null,
    poolsActive: pools,
    // The three prices are the organizer's; a player only ever sees their own (myPayment).
    ...(myRole === "organizer"
      ? { priceCents: session.priceCents, priceWomenCents: session.priceWomenCents }
      : { priceCents: null, priceWomenCents: null }),
    paymentRemindDays: session.paymentRemindDays,
    myPayment: null,
    approval: session.approval,
    whatsappCheck: session.whatsappCheck,
    requests: [], // filled in by the route, for the organizer
    inviteCode: session.inviteCode,
    myRole,
    myPlayerId,
    // Levels, the newbie tag, Playtomic ratings and phones are private: the organizer sees everyone's, a player only their own level.
    players:
      myRole === "organizer"
        ? players
        : // While the beginner court is set aside, who's on it is no secret (they're on that court), so the tag is sent.
          players.map((p) => ({ ...p, level: p.id === myPlayerId ? p.level : null, newbie: (coached || pools) && p.newbie, playtomicLevel: null, phone: null, awayRound: null, askedId: p.id === myPlayerId ? p.askedId : null, sub: p.id === myPlayerId && p.sub })),
    rounds: roundRows,
    beginnerRounds,
    standings,
    teamStandings: teams?.rows,
    beginnerStandings: beginnerTable(coached, tables?.beginner),
    nudges: myRole === "organizer" && split && !coached ? allNudges(players, bothTracks, session.courts, beginnerCourt) : undefined,
    warnings: myRole === "organizer" ? computeWarnings(players, roundRows, session.fixedTeams, parseCourtLabels(session.courtLabels ?? ""), false, coached || pools, session.finals || dropStarted) : [],
    counts,
    createdAt: session.createdAt,
  };
}
