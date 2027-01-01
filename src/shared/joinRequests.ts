// Asking to join. On a night with approval on, the invite link doesn't put anyone
// on the roster: it leaves a request, and the organizer approves it, puts it on the
// waitlist or declines it. Only then is there a spot, and something to pay.
import type { Gender } from "./genders";

/** A request as its player sees it. Approved ones aren't shown as requests: they're on the roster. */
export type MyRequest = "pending" | "declined";

/**
 * Whether our WhatsApp messages reach them: they tapped the link we sent ("confirmed"), haven't yet
 * ("sent"), or changed their number since ("changed"). Null: we never sent one.
 */
export type WhatsappCheck = "confirmed" | "sent" | "changed";

export type RequestStatus = "pending" | "approved" | "declined" | "cant_go";

/** What the organizer can do with one. */
export const REQUEST_ACTIONS = ["approve", "waitlist", "decline", "pending", "cant_go", "remove"] as const;
export type RequestAction = (typeof REQUEST_ACTIONS)[number];
export const isRequestAction = (v: unknown): v is RequestAction => REQUEST_ACTIONS.includes(v as RequestAction);

/** A request in the organizer's list. */
export interface RequestRow {
  id: string;
  userId: string;
  name: string;
  photo: string | null;
  page: string | null;
  gender: Gender | null;
  level: number | null;
  status: Exclude<RequestStatus, "approved">;
  /** Finished nights they've played with us. */
  nights: number;
  askedAt: number;
  whatsapp: WhatsappCheck | null;
}

/** "First night", "1 night", "5 nights". */
export const nightsText = (n: number): string => (n === 0 ? "First night" : `${n} night${n === 1 ? "" : "s"}`);

/**
 * How many may be in once `freed` spots opened up. On a night with approval the
 * organizer can keep people on the waitlist while there's room, so one person
 * leaving lets one person in, not everyone who'd fit.
 */
export function placesAfter(approval: boolean, maxPlayers: number, inNow: number, freed: number): number {
  return approval ? Math.min(maxPlayers, inNow + Math.max(0, freed)) : maxPlayers;
}
