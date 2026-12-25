import { eq } from "drizzle-orm";
import { shortName } from "../../shared/crowd";
import { gamesEach, matchDeadline, normalizeTeamFinals, partnerIn, singles, teamsIn, waitingUnits } from "../../shared/teamNight";
import type { PlayerRow, TeamFace, TeamInfo } from "../../shared/types";
import { sessionPlayers } from "../db/schema";
import type { DB, SessionRow } from "./detail";
import type { RosterRow } from "./teams";
import { inviteCode } from "./util";

/** Everything the invite page needs for finding a partner. Names and photos only for the night's own people; levels never. */
export async function teamInfoFor(db: DB, session: SessionRow, players: PlayerRow[], rows: RosterRow[], mine: RosterRow | undefined, withCode: string | undefined, timeZone: string): Promise<TeamInfo | null> {
  if (!session.fixedTeams) return null;
  const by = rows.find((p) => !!withCode && p.partnerCode === withCode && p.status !== "dropped");
  const inviter = by && players.find((p) => p.id === by.id);
  const face = (p: PlayerRow): TeamFace => ({ id: p.id, name: shortName(p.name), photo: p.photo ?? null });
  const me = mine && mine.status !== "dropped" ? players.find((p) => p.id === mine.id) : undefined;
  let code = mine?.partnerCode ?? null;
  if (me && !code) {
    code = inviteCode(10);
    await db.update(sessionPlayers).set({ partnerCode: code }).where(eq(sessionPlayers.id, me.id));
  }
  const partner = me && partnerIn(players, me);
  const find = (id: string | null) => (id ? players.find((p) => p.id === id && p.status !== "dropped") : undefined);
  const asked = me && find(me.askedId);
  const askedMe = me ? players.filter((p) => p.askedId === me.id && p.status !== "dropped") : [];
  const [kind, name = ""] = (mine?.partnerNews ?? "").split("|");
  return {
    finals: normalizeTeamFinals(session.teamFinals),
    gamesEach: gamesEach({ ...session, teamFinals: normalizeTeamFinals(session.teamFinals) }),
    teams: teamsIn(players).length,
    matchBy: matchDeadline(session.startsAt, timeZone),
    // The link is from them to a friend: it says who's asking, as any invitation does.
    invite: inviter ? { name: inviter.name.split(" ")[0], photo: inviter.photo ?? null, open: !partnerIn(players, inviter), mine: inviter.id === me?.id } : null,
    me: me
      ? {
          code: code!,
          name: me.name,
          photo: me.photo ?? null,
          partner: partner ? { ...face(partner), waiting: partner.status === "waitlist" } : null,
          asked: asked ? face(asked) : null,
          askedMe: askedMe.map(face),
          looking: partner ? [] : singles(players).filter((p) => p.id !== me.id && !partnerIn(players, p) && p.userId).map(face),
          news: kind === "left" || kind === "declined" ? { kind, name } : null,
          matchMe: mine!.matchMe,
          sub: mine!.sub,
          soloOk: mine!.soloOk,
          place: me.status === "waitlist" ? waitingUnits(players).findIndex((unit) => unit.some((p) => p.id === me.id)) + 1 : null,
        }
      : null,
  };
}
