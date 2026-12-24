import type { PlayerRow } from "./types";

/** Someone playing tonight, as shown in the "Who's playing" picture. */
export interface CrowdFace {
  /** First name and last initial. */
  name: string;
  photo: string | null;
}

/** One place in line on the waitlist. */
export interface StandbyRow {
  name: string;
  me: boolean;
}

/** "Dana Levi" → "Dana L."; a single name stays as it is. */
export function shortName(name: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts.length > 1 ? parts[parts.length - 1] : "";
  return last ? `${parts[0]} ${[...last][0].toUpperCase()}.` : parts[0];
}

type Entry = Pick<PlayerRow, "id" | "name" | "photo" | "status" | "joinedAt">;

/** Everyone who has a place, first sign-ups first. */
export function crowdOf(players: Entry[]): CrowdFace[] {
  return players
    .filter((p) => p.status === "confirmed" || p.status === "checked_in")
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({ name: shortName(p.name), photo: p.photo ?? null }));
}

/** The waitlist in the order places are given out (see promotable in newbieCap.ts): who signed up first. */
export function standbyOf(players: Entry[], myId: string): StandbyRow[] {
  return players
    .filter((p) => p.status === "waitlist")
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({ name: shortName(p.name), me: p.id === myId }));
}

/**
 * Which rows of a long line to show: the first, and the player's own with two on
 * each side. A number stands for that many people left out.
 */
export function standbyWindow(total: number, mine: number): ({ row: number } | { hidden: number })[] {
  const keep = new Set<number>([0]);
  for (let i = mine - 2; i <= mine + 2; i++) if (i >= 0 && i < total) keep.add(i);
  const out: ({ row: number } | { hidden: number })[] = [];
  let hidden = 0;
  for (let i = 0; i <= total; i++) {
    if (i < total && (total <= 7 || keep.has(i))) {
      if (hidden) out.push({ hidden });
      hidden = 0;
      out.push({ row: i });
    } else if (i < total) hidden++;
    else if (hidden) out.push({ hidden });
  }
  return out;
}

export interface Bubble {
  /** Center and size, in hundredths of the picture's width. */
  x: number;
  y: number;
  size: number;
  tilt: number;
}

/**
 * Everyone squeezed together like a group picture: a sunflower spiral, wider than
 * tall, that overlaps on purpose. Bubbles shrink as the night fills.
 */
export function squeezeIn(count: number): { bubbles: Bubble[]; height: number } {
  if (count <= 0) return { bubbles: [], height: 0 };
  const size = Math.min(26, 50 / (0.68 * Math.sqrt(count) + 0.62));
  const step = size * 0.52;
  const raw = Array.from({ length: count }, (_, i) => {
    const angle = i * 2.39996;
    const r = step * Math.sqrt(count === 1 ? 0 : i + 0.4);
    // Repeatable unevenness, so the picture looks like people and not a grid.
    const wobble = Math.sin(i * 12.9898);
    return { x: Math.cos(angle) * r * 1.32, y: Math.sin(angle) * r * 0.82, size: size * (1.04 + wobble * 0.12), tilt: Math.round(wobble * 9) };
  });
  const left = Math.min(...raw.map((b) => b.x - b.size / 2));
  const right = Math.max(...raw.map((b) => b.x + b.size / 2));
  const top = Math.min(...raw.map((b) => b.y - b.size / 2));
  const bottom = Math.max(...raw.map((b) => b.y + b.size / 2));
  // A handful stay at their own size in the middle; a crowd fills the width.
  const fit = count < 7 ? Math.min(1, 100 / (right - left)) : 100 / (right - left);
  const bubbles = raw.map((b) => ({ x: (b.x - (left + right) / 2) * fit + 50, y: (b.y - top) * fit, size: b.size * fit, tilt: b.tilt }));
  return { bubbles, height: (bottom - top) * fit };
}
