// The optional questions on the profile: tennis, Instagram, who sent them.
// Nothing here is needed to play. Tennis and who sent them are only seen by the
// player and admins; Instagram and the birthday are on their profile for signed-in
// players unless they hid them (showInstagram, showBirthday).
import { NOTIFY_WAYS } from "./gameTexts";
import type { NotifyChoice } from "./gameTexts";

export interface ProfileExtras extends NotifyChoice {
  /** null: hasn't said. */
  playsTennis: boolean | null;
  /** NTRP tennis rating in half steps. null with playsTennis true means "not sure". */
  ntrp: number | null;
  /** Instagram handle, without the @. */
  instagram: string | null;
  /** Who invited them, or how they heard about us, in their words. */
  heardFrom: string | null;
  /** Other signed-in players see the birthday (never the year) and star sign. null: never touched, so they do; only false hides it. */
  showBirthday: boolean | null;
  /** The same for Instagram. */
  showInstagram: boolean | null;
  /** Anyone with the profile link sees the photo, signed in or not. Only true does it: photos are private unless the player says otherwise. */
  publicPhoto: boolean | null;
}

export const EMPTY_EXTRAS: ProfileExtras = { playsTennis: null, ntrp: null, instagram: null, heardFrom: null, showBirthday: null, showInstagram: null, publicPhoto: null, gameWhatsapp: null, gameTexts: null, gameEmail: null };

/** The ratings to pick from; the ends stand for everything beyond them. */
export const NTRP_LEVELS: { value: number; label: string }[] = [
  { value: 2, label: "2.0 or lower" },
  { value: 2.5, label: "2.5" },
  { value: 3, label: "3.0" },
  { value: 3.5, label: "3.5" },
  { value: 4, label: "4.0" },
  { value: 4.5, label: "4.5" },
  { value: 5, label: "5.0 or higher" },
];

const HEARD_MAX = 120;

/** "@ana.ruiz", "ana.ruiz" or a pasted profile link → "ana.ruiz". Empty means "didn't say". */
export function parseInstagram(v: unknown): string | null | "invalid" {
  if (v == null) return null;
  if (typeof v !== "string") return "invalid";
  const handle = v
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/[/?#].*$/, "")
    .replace(/^@/, "");
  if (!handle) return v.trim() ? "invalid" : null;
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle.toLowerCase() : "invalid";
}

/** "Tennis 3.5", "Plays tennis", "No tennis", or null when they haven't said. */
export function tennisLabel(p: Pick<ProfileExtras, "playsTennis" | "ntrp">): string | null {
  if (p.playsTennis == null) return null;
  if (!p.playsTennis) return "No tennis";
  const ntrp = NTRP_LEVELS.find((l) => l.value === p.ntrp);
  return ntrp ? `Tennis ${ntrp.label}` : "Plays tennis";
}

export type ExtrasResult = { ok: true; extras: Partial<ProfileExtras> } | { ok: false; error: string };

/** The optional answers in a request. Only what was sent comes back, so a form without a question never wipes its answer. */
export function readExtras(input: Record<string, unknown>): ExtrasResult {
  const extras: Partial<ProfileExtras> = {};
  if ("playsTennis" in input) {
    const plays = input.playsTennis;
    if (plays !== null && typeof plays !== "boolean") return { ok: false, error: "Say yes or no to tennis" };
    const ntrp = input.ntrp ?? null;
    if (plays && ntrp !== null && !NTRP_LEVELS.some((l) => l.value === ntrp)) return { ok: false, error: "Pick one of the tennis levels" };
    extras.playsTennis = plays;
    extras.ntrp = plays ? (ntrp as number | null) : null;
  }
  if ("instagram" in input) {
    const instagram = parseInstagram(input.instagram);
    if (instagram === "invalid") return { ok: false, error: "That Instagram name doesn't look right" };
    extras.instagram = instagram;
  }
  if ("heardFrom" in input) {
    const heard = typeof input.heardFrom === "string" ? input.heardFrom.trim().replace(/\s+/g, " ").slice(0, HEARD_MAX) : "";
    extras.heardFrom = heard || null;
  }
  for (const key of ["showBirthday", "showInstagram", "publicPhoto"] as const) {
    if (!(key in input)) continue;
    if (typeof input[key] !== "boolean") return { ok: false, error: "Say whether other players can see it" };
    extras[key] = input[key];
  }
  for (const { key, label } of NOTIFY_WAYS) {
    if (!(key in input)) continue;
    const answer = input[key];
    if (typeof answer !== "boolean") return { ok: false, error: `Say yes or no to ${label} about new games` };
    extras[key] = answer;
  }
  return { ok: true, extras };
}
