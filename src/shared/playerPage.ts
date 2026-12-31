// A player's own page: their level, their numbers, the nights they played and the ones coming
// up, on a link they can share (/p/andrew-3f9c0a71b2de). It opens without signing in, so what
// it may show is decided here and in src/worker/routes/players.ts: a first name and last
// initial, never a phone, email, birthday or Instagram. The photo and the upcoming nights
// depend on who is looking.
import { publicName } from "./claim";
import type { Gender } from "./genders";
import { levelMeta } from "./levels";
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
  stats: PageStats;
  past: PastNight[];
  /** Null when the viewer can't see them: signed out, or their own profile isn't finished. */
  upcoming: UpcomingNight[] | null;
  upcomingCount: number;
  viewer: "you" | "member" | "unfinished" | "signed-out";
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

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** What chat apps show under the link. No upcoming nights: anyone in the chat can read it. */
export function pageMeta(p: { name: string; level: number | null; stats: PageStats }): { title: string; description: string } {
  const level = levelMeta(p.level)?.label;
  const s = p.stats;
  const numbers = s.games > 0 ? `${count(s.points, "point")} won, ${count(s.games, "game")} played, ${winPercent(s)}% wins` : "First game coming soon";
  return { title: `${p.name} plays at BH Padel`, description: `${level ? `${level}. ` : ""}${numbers}.` };
}

export const onNight = (status: PlayerStatus | string) => status !== "dropped";
