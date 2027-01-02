import { eq } from "drizzle-orm";
import { shareCards } from "../db/schema";
import type { DB } from "./detail";
import { loadPlayers, loadSessionByCode, loadTracks } from "./detail";
import { teamTable } from "./finals";
import { computeStandings } from "../../shared/standings";
import { whenText } from "../../shared/whatsapp";

// Link previews (WhatsApp, iMessage, Slack…) read the HTML, not the app, so
// the Worker rewrites the SPA shell's <title>/og:* tags for shared links:
// the invite link reads as the night's name, when and where, or the final standings once it's over.
export interface PageMeta {
  title: string;
  description: string;
  /** The picture, when it isn't the site's own (a file in public/). */
  image?: string;
}

/** The card for a sign-up night. Raise ?v= when the picture changes: chat apps keep the old one. */
export const PROFILE_NIGHT_META: PageMeta = {
  title: "Sign up or update your profile",
  description: "New here? Sign up in a minute. Already a member? Check that your details and level are right.",
  image: "/og-profile.png?v=2",
};

/** The card for /activate, for players who have been before. Raise ?v= when the picture changes, as above. */
export const ACTIVATE_META: PageMeta = {
  title: "Activate your player profile",
  description: "Played with us before? Your profile is already started. Add your photo, set your level and see your points.",
  image: "/og-activate.png?v=1",
};

/** What someone needs to decide from a chat: when, where, what it's like, and whether to hurry. */
export function inviteText(
  night: { startsAt: number | null; venue: string | null; maxPlayers: number; fixedTeams: boolean; mixedPairs: boolean; status: string; approval?: boolean },
  inCount: number,
  timeZone: string,
): string {
  const when = night.startsAt == null ? null : whenText(night.startsAt, timeZone);
  const whenWhere = when && night.venue ? `${when}, ${night.venue}` : (when ?? night.venue);
  const left = Math.max(0, night.maxPlayers - inCount);
  // Only say how full it is once that helps: "0 of 64 in" puts people off.
  const spots =
    left === 0 ? "Full, but you can join the waitlist" : left <= night.maxPlayers / 4 ? `Only ${left} spot${left === 1 ? "" : "s"} left` : inCount >= 8 ? `${inCount} people are in` : null;
  const play = night.fixedTeams ? "Same partner all night" : night.mixedPairs ? "A new partner every game, one woman and one man per team" : "A new partner every game";
  const go = night.status === "active" ? "We're playing now, so come join the next round" : left === 0 ? null : night.approval ? "Tap to ask for a spot" : "Tap to save your spot";
  return [whenWhere, play, spots, go]
    .filter(Boolean)
    .map((x) => `${x}.`)
    .join(" ");
}

/** Once its picture has been drawn (ClaimAdmin.tsx), a sign-up night's link shows the players and their points. */
async function claimMeta(db: DB, sessionId: string, code: string): Promise<PageMeta | null> {
  const [card] = await db.select({ updatedAt: shareCards.updatedAt }).from(shareCards).where(eq(shareCards.sessionId, sessionId)).limit(1);
  if (!card) return null;
  return {
    title: "Claim your profile. Count your points.",
    description: "If you've played with us, enter your number and your points are yours. New? Sign up the same way.",
    image: `/api/join/${encodeURIComponent(code)}/card?v=${card.updatedAt}`,
  };
}

export async function previewFor(db: DB, code: string, timeZone = "America/New_York"): Promise<PageMeta | null> {
  const loaded = await loadSessionByCode(db, code);
  if (!loaded) return null;
  const { session } = loaded;
  const players = await loadPlayers(db, session.id);
  const tracks = await loadTracks(db, session.id);
  const standings = (session.fixedTeams ? teamTable(session, players, tracks).rows : computeStandings(players, tracks.main)).filter((s) => s.ranked);
  const podium = standings
    .slice(0, 3)
    .map((s, i) => `${["🥇", "🥈", "🥉"][i]} ${s.name}${session.teamFinals ? "" : ` ${s.points}`}`)
    .join(" · ");
  const inCount = players.filter((p) => p.status === "confirmed" || p.status === "checked_in").length;

  if (session.status === "complete") {
    return { title: `${session.name} · final standings`, description: podium || "This night is over." };
  }
  if (session.status === "cancelled") {
    return { title: session.name, description: "This night was cancelled." };
  }
  if (session.profileNight) return (await claimMeta(db, session.id, code)) ?? PROFILE_NIGHT_META;
  return { title: session.name, description: inviteText(session, inCount, timeZone) };
}
