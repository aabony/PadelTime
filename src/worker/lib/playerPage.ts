import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { parseGender } from "../../shared/genders";
import { normalizeLevel } from "../../shared/levels";
import { ownPhoto } from "../../shared/photo";
import { addUp, isUpcoming, onNight, pageCodeFrom, pageNames, pagePath } from "../../shared/playerPage";
import type { PastNight, PlayerPage, UpcomingNight } from "../../shared/playerPage";
import { isProfileComplete } from "../../shared/profile";
import { beginnerCourtOf } from "../../shared/formats/pools";
import { teamTable } from "./finals";
import { computeStandings } from "../../shared/standings";
import type { PlayerRow } from "../../shared/types";
import { gameSessions, playerResults, sessionPlayers, user } from "../db/schema";
import type { AuthedUser } from "../routes/context";
import { loadPlayersFor, loadTracksFor, poolStandings, splitTables } from "./detail";
import type { DB, SessionRow, Tracks } from "./detail";
import { now } from "./util";

/** 48 random bits: a link can't be guessed or counted through. */
function newPageCode(): string {
  return [...crypto.getRandomValues(new Uint8Array(6))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** The address of someone's page. Accounts made since the column was added get their code the first time it's asked for. */
export async function pagePathFor(db: DB, userId: string): Promise<string | null> {
  const read = async () => (await db.select().from(user).where(eq(user.id, userId)).limit(1))[0];
  let row = await read();
  if (row && !row.pageCode) {
    // Only where it's still empty, then read back: two requests at once end up with the same link.
    await db.update(user).set({ pageCode: newPageCode() }).where(and(eq(user.id, userId), isNull(user.pageCode)));
    row = await read();
  }
  return row?.pageCode ? pagePath(pageNames(row).first, row.pageCode) : null;
}

/** A new address; the old one stops working. */
export async function replacePageCode(db: DB, userId: string): Promise<string | null> {
  await db.update(user).set({ pageCode: newPageCode() }).where(eq(user.id, userId));
  return pagePathFor(db, userId);
}

/** Their place in the table the night's results show them in. */
function placeOf(session: SessionRow, players: PlayerRow[], tracks: Tracks, playerId: string): PastNight["place"] {
  const all = [...tracks.main, ...tracks.beginner];
  const split = splitTables(session, players) ? poolStandings(players, all, beginnerCourtOf(session)) : null;
  const tables = session.fixedTeams
    ? [{ table: "teams" as const, rows: teamTable(session, players, tracks).rows }]
    : [
        { table: "all" as const, rows: split ? split.ladder : computeStandings(players, tracks.main) },
        ...(split ? [{ table: "beginner" as const, rows: split.beginner }] : []),
      ];
  const places = tables.flatMap(({ table, rows }) => {
    const ranked = rows.filter((r) => r.ranked);
    const i = ranked.findIndex((r) => r.playerId === playerId || !!r.members?.includes(playerId));
    return i < 0 ? [] : [{ rank: i + 1, of: ranked.length, table, played: ranked[i].played }];
  });
  // On both tables (moved between courts): the one they played most of the night in.
  const best = places.sort((a, b) => b.played - a.played)[0];
  return best ? { rank: best.rank, of: best.of, table: best.table } : null;
}

/** Everything a player's page shows this viewer, or null when the link leads nowhere. */
export async function loadPlayerPage(db: DB, slug: string, viewer: AuthedUser | null): Promise<PlayerPage | null> {
  const code = pageCodeFrom(slug);
  if (!code) return null;
  const [person] = await db.select().from(user).where(eq(user.pageCode, code)).limit(1);
  if (!person) return null;

  const you = viewer?.id === person.id;
  const entries = await db
    .select({ session: gameSessions, playerId: sessionPlayers.id, status: sessionPlayers.status })
    .from(sessionPlayers)
    .innerJoin(gameSessions, eq(gameSessions.id, sessionPlayers.sessionId))
    .where(eq(sessionPlayers.userId, person.id));

  // Nights the viewer was on as well: those can link to the night itself, and open the photo.
  const theirs = viewer
    ? await db.select({ sessionId: sessionPlayers.sessionId, status: sessionPlayers.status }).from(sessionPlayers).where(eq(sessionPlayers.userId, viewer.id))
    : [];
  const viewerOn = new Set(theirs.filter((r) => onNight(r.status)).map((r) => r.sessionId));
  const linkTo = (s: SessionRow) => (viewer?.isAdmin || viewerOn.has(s.id) ? s.inviteCode : null);

  // Finished nights only, as on the claim list: tests are cancelled nights, and a night in play isn't settled.
  const sums = await db
    .select({
      sessionId: playerResults.sessionId,
      points: sql<number>`sum(${playerResults.pointsFor})`,
      games: sql<number>`count(*)`,
      wins: sql<number>`sum(case when ${playerResults.result} = 'win' then 1 else 0 end)`,
      losses: sql<number>`sum(case when ${playerResults.result} = 'loss' then 1 else 0 end)`,
      ties: sql<number>`sum(case when ${playerResults.result} = 'tie' then 1 else 0 end)`,
    })
    .from(playerResults)
    .innerJoin(sessionPlayers, eq(sessionPlayers.id, playerResults.playerId))
    .innerJoin(gameSessions, and(eq(gameSessions.id, playerResults.sessionId), inArray(gameSessions.status, ["complete"])))
    .where(eq(sessionPlayers.userId, person.id))
    .groupBy(playerResults.sessionId);
  const played = sums.flatMap((s) => {
    const entry = entries.find((e) => e.session.id === s.sessionId);
    return entry ? [{ ...entry, sums: s }] : [];
  });
  const ids = played.map((p) => p.session.id);
  const [rosters, tracks] = await Promise.all([loadPlayersFor(db, ids), loadTracksFor(db, ids)]);
  const past: PastNight[] = played
    .map(({ session, playerId, sums: s }) => ({
      id: session.id,
      name: session.name,
      startsAt: session.startsAt ?? session.createdAt,
      points: Number(s.points),
      games: Number(s.games),
      wins: Number(s.wins),
      losses: Number(s.losses),
      ties: Number(s.ties),
      place: placeOf(session, rosters.get(session.id) ?? [], tracks.get(session.id) ?? { main: [], beginner: [], finals: [], fun: [] }, playerId),
      code: linkTo(session),
    }))
    .sort((a, b) => b.startsAt - a.startsAt);

  // A sign-up night (profileNight) isn't a game.
  const at = now();
  const next = entries.filter((e) => onNight(e.status) && !e.session.profileNight && isUpcoming(e.session, at));
  // Where somebody will be, and when, is for people we know: signed in, with a finished profile.
  const mayKnow = you || (!!viewer && (viewer.isAdmin || isProfileComplete(viewer)));
  const upcoming: UpcomingNight[] | null = mayKnow
    ? next
        .map(({ session, status }) => ({
          id: session.id,
          name: session.name,
          startsAt: session.startsAt,
          durationMin: session.durationMin,
          venue: session.venue,
          live: session.status === "active",
          waitlist: status === "waitlist",
          code: linkTo(session),
        }))
        .sort((a, b) => (a.startsAt ?? Infinity) - (b.startsAt ?? Infinity))
    : null;

  // The same rule as GET /photos/:id, which would refuse anyone else.
  const mayOpenPhoto = you || !!viewer?.isAdmin || entries.some((e) => onNight(e.status) && viewerOn.has(e.session.id));
  const { first, name } = pageNames(person);
  return {
    name,
    path: pagePath(first, code),
    gender: parseGender(person.gender),
    level: normalizeLevel(person.level),
    photo: mayOpenPhoto ? ownPhoto(person.image) : null,
    stats: addUp(past),
    past,
    upcoming,
    upcomingCount: next.length,
    viewer: you ? "you" : mayKnow ? "member" : viewer ? "unfinished" : "signed-out",
  };
}
