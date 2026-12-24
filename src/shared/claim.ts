// The "Claim your profile" list on a sign-up night's link: everyone who has played, with
// their points. The page opens without signing in, so it only ever carries a first name
// and a last initial. No numbers, emails or photos.

export interface ClaimPlayer {
  /** One of their roster entries, never the account's own id. */
  id: string;
  name: string;
  points: number;
  games: number;
  nights: number;
  /** They have signed in with a code texted to their own number. */
  claimed: boolean;
}

/** "Dana Levi" → "Dana L." */
export function publicName(first: string | null, last: string | null): string {
  const f = (first ?? "").trim().replace(/\s+/g, " ");
  const initial = [...(last ?? "").trim()][0];
  return initial ? `${f} ${initial.toLocaleUpperCase()}.` : f;
}

/** Most points first; more points from fewer games wins a tie, then the name. */
export function rankClaims(rows: ClaimPlayer[]): ClaimPlayer[] {
  return [...rows].sort((a, b) => b.points - a.points || a.games - b.games || a.name.localeCompare(b.name));
}

/** What the page shows about claiming, with the night's own link picture for an admin. */
export interface ClaimInfo {
  players: ClaimPlayer[];
  /** The signed-in person's own entry, if they're on the list. */
  you: string | null;
  /** Admins only: people waiting for a yes, and which list the link picture was drawn from. */
  admin: { requests: ClaimRequest[]; cardHash: string | null } | null;
}

export interface ClaimRequest {
  id: string;
  /** Whose profile. */
  player: string;
  /** What they typed. */
  name: string;
  phone: string;
  createdAt: number;
}

/** Wrong numbers allowed per player and day; after that the organizer decides. */
export const MAX_CLAIM_MISSES = 8;
/** Open requests kept per player, so nobody can flood the organizer. */
export const MAX_OPEN_REQUESTS = 3;

/** Changes whenever the link picture should: what it was drawn from, in short. */
export function cardHash(players: ClaimPlayer[]): string {
  const s = `v1|${players.map((p) => `${p.name}:${p.points}`).join("|")}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
