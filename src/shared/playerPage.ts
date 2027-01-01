// A player's profile: their level, birthday, Instagram, numbers, the nights they played and the
// ones coming up (/p/andrew-3f9c0a71b2de). Only signed-in players with a finished profile of
// their own can open it; signed out, the link shows a small public version (PublicPage). What it may show is decided in src/worker/lib/playerPage.ts: a first
// name and last initial, never a phone, email or birth year. The birthday and Instagram are
// there unless the player hid them, and the photo depends on who is looking.
import type { Birthday } from "./birthday";
import { publicName } from "./claim";
import type { Gender } from "./genders";
import type { PlayerStatus } from "./types";

export interface PageStats {
  points: number;
  games: number;
  wins: number;
  losses: number;
  ties: number;
  nights: number;
}

export interface PastNight {
  id: string;
  name: string;
  startsAt: number | null;
  points: number;
  games: number;
  wins: number;
  losses: number;
  ties: number;
  /** Their place in that night's table and how many it lists; null with too few games to be ranked. */
  place: { rank: number; of: number; table: "all" | "teams" | "beginner" } | null;
  /** The night's link, only for someone who was on it: its results carry everyone's full name. */
  code: string | null;
}

export interface UpcomingNight {
  id: string;
  name: string;
  startsAt: number | null;
  durationMin: number | null;
  venue: string | null;
  live: boolean;
  waitlist: boolean;
  /** The night's link, only for someone who is on it too. */
  code: string | null;
}

export interface PlayerPage {
  name: string;
  /** Address of this page, without the site. */
  path: string;
  gender: Gender | null;
  level: number | null;
  /** Only for people allowed to open it: themselves, admins and players from the same night. */
  photo: string | null;
  /** Day, month and star sign. Null when others don't get to see it; on your own page it's there either way. */
  birthday: Birthday | null;
  /** Instagram handle without the @, on the same terms. */
  instagram: string | null;
  /** On your own page: what the others see of these two. Null on anyone else's. */
  shows: { birthday: boolean; instagram: boolean; publicPhoto: boolean } | null;
  stats: PageStats;
  past: PastNight[];
  upcoming: UpcomingNight[];
  viewer: "you" | "member";
}

/** What the link opens for anyone who isn't signed in. */
export interface PublicPage {
  viewer: "public";
  name: string;
  path: string;
  /** Only of a player who chose to show it here. */
  photo: string | null;
  stats: PageStats;
  /** Without links to the nights. */
  past: PastNight[];
}

const CODE = /(?:^|-)([0-9a-f]{12})$/;

/** The code at the end of the address; the name before it is only there to be read. */
export function pageCodeFrom(slug: string): string | null {
  return slug.toLowerCase().match(CODE)?.[1] ?? null;
}

export function pagePath(first: string, code: string): string {
  const slug = first
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
  return `/p/${slug ? `${slug}-` : ""}${code}`;
}

/** First name and last name, from the profile or from an account that only has a display name. */
export function pageNames(u: { firstName: string | null; lastName: string | null; name: string }): { first: string; name: string } {
  const [head = "", ...rest] = u.name.trim().split(/\s+/);
  const first = u.firstName?.trim() || head || "Player";
  return { first, name: publicName(first, u.firstName ? u.lastName : rest.join(" ")) };
}

/** Whether a signed-up night still counts as coming up: one never marked finished drops off the day after. */
export function isUpcoming(night: { status: string; startsAt: number | null }, at: number): boolean {
  if (!["open", "checkin", "active"].includes(night.status)) return false;
  return night.startsAt == null || night.startsAt > at - 24 * 3600_000;
}

export function addUp(nights: Omit<PageStats, "nights">[]): PageStats {
  const sum = (k: keyof Omit<PageStats, "nights">) => nights.reduce((n, x) => n + x[k], 0);
  return { points: sum("points"), games: sum("games"), wins: sum("wins"), losses: sum("losses"), ties: sum("ties"), nights: nights.length };
}

/** Wins out of all games, in percent. A tie is a game that wasn't won. Null before a first game. */
export function winPercent(s: { wins: number; games: number }): number | null {
  return s.games > 0 ? Math.round((s.wins / s.games) * 100) : null;
}

export function ordinal(n: number): string {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;
}

/** What chat apps show under the link: no more than the public version has. */
export function pageMeta(p: Pick<PublicPage, "name" | "stats">): { title: string; description: string } {
  const { points, games } = p.stats;
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const numbers = games > 0 ? `${count(points, "point")} won, ${count(games, "game")} played, ${winPercent(p.stats)}% won. ` : "";
  return { title: `${p.name} plays at BH Padel`, description: `${numbers}Join me for padel nights in Miami.` };
}

export const onNight = (status: PlayerStatus | string) => status !== "dropped";
