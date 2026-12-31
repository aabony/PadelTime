import type { PlayerStatus, SessionStatus } from "./types";

/** What the home screen needs to know about a night to place it. */
export interface HomeNight {
  status: SessionStatus;
  startsAt: number | null;
  durationMin: number | null;
  myStatus: PlayerStatus | null;
}

/** How long after its start a night nobody closed still counts as coming up. */
export const FORGOTTEN_AFTER_MS = 12 * 3600_000;

export const isIn = (n: HomeNight) => n.myStatus != null && n.myStatus !== "dropped";
const forgotten = (n: HomeNight, now: number) => n.startsAt != null && n.startsAt + FORGOTTEN_AFTER_MS < now;

/** Still worth turning up for: a night with no length set counts as two hours. */
const notOver = (n: HomeNight, now: number) => n.startsAt == null || n.startsAt + (n.durationMin ?? 120) * 60_000 > now;

/** Soonest first; no date yet goes after those, and nights left open long ago go last. */
function byDate(now: number) {
  const rank = (n: HomeNight) => (forgotten(n, now) ? 2 : n.startsAt == null ? 1 : 0);
  return (a: HomeNight, b: HomeNight) => rank(a) - rank(b) || (a.startsAt ?? 0) - (b.startsAt ?? 0);
}

/**
 * The home screen's lists. "Up next" is the nights they're in and the ones they run
 * (an admin runs them all); the ones they could still join come separately.
 */
export function homeNights<T extends HomeNight>(nights: T[], runs: (n: T) => boolean, now: number) {
  const coming = nights.filter((n) => n.status !== "complete" && n.status !== "cancelled").sort(byDate(now));
  return {
    upNext: coming.filter((n) => isIn(n) || runs(n)),
    canJoin: coming.filter((n) => !isIn(n) && !runs(n) && n.status !== "draft" && notOver(n, now)),
    past: nights.filter((n) => n.status === "complete").sort((a, b) => (b.startsAt ?? 0) - (a.startsAt ?? 0)),
  };
}

/** The one night at the top of the home screen: the first they're in or run, or else the first they could join. */
export function headlineNight<T extends HomeNight>(upNext: T[], canJoin: T[], now: number): T | null {
  const live = (n: T) => !forgotten(n, now);
  return upNext.find((n) => n.status === "active" && live(n)) ?? upNext.find(live) ?? canJoin[0] ?? null;
}

/** "Tonight", "Tomorrow", "In 5 days": how far off a night is, by calendar day. Null when it has no date or is in the past. */
export function howSoon(startsAt: number | null, now: number): string | null {
  if (startsAt == null) return null;
  const day = (ms: number) => {
    const d = new Date(ms);
    return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86_400_000;
  };
  const days = day(startsAt) - day(now);
  if (days < 0) return null;
  if (days === 0) return new Date(startsAt).getHours() >= 17 ? "Tonight" : "Today";
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}
