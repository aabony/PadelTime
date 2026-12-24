import { isPhoneAccountEmail, phoneAccountEmail } from "./phone";

// The "Claim your profile" page on a sign-up night's link: everyone who has played, with
// their points. The page opens without signing in, so it only ever carries a first name
// and a last initial. No numbers, emails or photos.
//
// Nobody claims by picking a name. They type their number or email, enter the code sent to
// it, and are signed in to whichever account has it. Whether there was one is only known
// after the code, so the page never tells anyone whose number or email is on file.

export interface ClaimPlayer {
  /** One of their roster entries, never the account's own id. */
  id: string;
  name: string;
  points: number;
  games: number;
  nights: number;
  /** They have signed in with a code texted to their own number, or signed up on this night. */
  claimed: boolean;
}

/**
 * Where the person looking stands:
 *  - "out": not signed in.
 *  - "known": signed in to an account we know something about.
 *  - "unknown": signed in with a number or email that wasn't on any account.
 *  - "waiting": the same, and they've asked the organizer to match them to a player.
 */
export type ClaimStage = "out" | "known" | "unknown" | "waiting";

/** What the page shows about claiming, with the night's own link picture for an admin. */
export interface ClaimInfo {
  players: ClaimPlayer[];
  /** The signed-in person's own entry, if they're on the list. */
  you: string | null;
  stage: ClaimStage;
  /** Admins only: people waiting for a yes, and which list the link picture was drawn from. */
  admin: { requests: ClaimRequest[]; cardHash: string | null } | null;
}

export interface ClaimRequest {
  id: string;
  /** Whose profile. */
  player: string;
  /** The full name they gave. */
  name: string;
  /** The number or email they signed in with. */
  contact: string;
}

/** Open requests kept per player, so nobody can flood the organizer. */
export const MAX_OPEN_REQUESTS = 3;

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

/** Changes whenever the link picture should: what it was drawn from, in short. */
export function cardHash(players: ClaimPlayer[]): string {
  const s = `v2|${players.map((p) => `${p.name}:${p.points}`).join("|")}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export interface WaysIn {
  phone: string | null;
  phoneVerified: boolean;
  email: string;
  emailVerified: boolean;
}

/**
 * The organizer said yes: how the player's account is signed in to from now on. What the
 * person just confirmed by code replaces what was there; anything they didn't give stays.
 */
export function waysInAfterMerge(player: WaysIn, confirmed: WaysIn): WaysIn {
  const phone = confirmed.phone && confirmed.phoneVerified ? confirmed.phone : null;
  const email = isPhoneAccountEmail(confirmed.email) ? null : confirmed.email;
  return {
    phone: phone ?? player.phone,
    phoneVerified: phone ? true : player.phoneVerified,
    // A stand-in email is made from the number: it has to follow the number, or the old one blocks whoever has that number.
    email: email ?? (phone && isPhoneAccountEmail(player.email) ? phoneAccountEmail(phone) : player.email),
    emailVerified: email ? confirmed.emailVerified : player.emailVerified,
  };
}
