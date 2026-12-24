import type { IconName } from "./icons";
import type { TeamFinals } from "./teamNight";
import type { FormatKey } from "./types";

// Night types: what kind of night the organizer is running. Each one is a
// bundle of the session's switches — the format (how courts are dealt), the
// beginner court and competitive sit-outs — so the form asks one question
// instead of six. The switches stay available under "Fine-tune"; a session
// whose switches match no type reads as "Custom".

// Each name leads with the padel format it runs on, so the organizer sees
// "Americano" or "Mexicano" without opening Fine-tune.
export type NightTypeKey = "social" | "open" | "tournament" | "team";

export interface NightTypeFlags {
  format: FormatKey;
  beginnerCourt: boolean;
  competitiveSitouts: boolean;
  /** One partner all night. */
  fixedTeams: boolean;
}

export interface NightType extends NightTypeFlags {
  key: NightTypeKey;
  name: string;
  icon: IconName;
  tagline: string;
  /** One line for the picker. */
  blurb: string;
  /** What to print on the flyer / sign-up page. */
  flyer: string;
}

export const NIGHT_TYPES: Record<NightTypeKey, NightType> = {
  social: {
    key: "social",
    name: "Americano / Social",
    icon: "americano",
    tagline: "Everyone mixes",
    blurb: "New partner every round, courts drawn for variety, equal games for all. For a room that's roughly even.",
    flyer: "All levels welcome.",
    format: "americano",
    beginnerCourt: false,
    competitiveSitouts: false,
    fixedTeams: false,
  },
  open: {
    key: "open",
    name: "Mexicano / Open night",
    icon: "mexicano",
    tagline: "Mixed room, beginner court",
    blurb: "Winners play winners on the ladder; the newbies you tag get the first court to themselves. For a few strong players and a lot of beginners.",
    flyer: "Ladder play plus a beginner court — limited newbie spots.",
    format: "mexicano",
    beginnerCourt: true,
    competitiveSitouts: false,
    fixedTeams: false,
  },
  tournament: {
    key: "tournament",
    name: "Mexicano / Tournament",
    icon: "trophy",
    tagline: "Earn your court time",
    blurb: "The ladder deals the courts and, after the round you pick, the bottom of the table sits out. Beginner court too if newbies show.",
    flyer: "Competitive night — after the first rounds, the table decides who plays.",
    format: "mexicano",
    beginnerCourt: true,
    competitiveSitouts: true,
    fixedTeams: false,
  },
  team: {
    key: "team",
    name: "Team Mexicano",
    icon: "teams",
    tagline: "Same partner all night",
    blurb: "Players pick a partner or get matched. Winners play winners, then the top teams play finals.",
    flyer: "One partner, all night. Bring one or find one here.",
    format: "mexicano",
    beginnerCourt: false,
    competitiveSitouts: false,
    fixedTeams: true,
  },
};

/** What a team night starts from, besides its switches: first games by level, 16-point games, then four teams in the finals. */
export const TEAM_NIGHT_SETUP = { groupByLevel: true, pointsPerMatch: 16, teamFinals: 4 } as const;

interface Setup extends NightTypeFlags {
  groupByLevel: boolean;
  pointsPerMatch: number;
  teamFinals: TeamFinals;
}

/**
 * A form after its night type is picked: the type's switches, and on the way in
 * or out of a team night the setup that goes with it. `points` is what the
 * other types start from; null keeps the form's (they're locked once a score is in).
 */
export function pickNightType<T extends Setup>(form: T, key: NightTypeKey, points: number | null): T {
  const next = { ...form, ...flagsOf(key) };
  if (next.fixedTeams === form.fixedTeams) return next;
  if (next.fixedTeams) return { ...next, ...TEAM_NIGHT_SETUP, pointsPerMatch: points == null ? form.pointsPerMatch : TEAM_NIGHT_SETUP.pointsPerMatch };
  return { ...next, groupByLevel: false, teamFinals: 0, pointsPerMatch: points ?? form.pointsPerMatch };
}

export const NIGHT_TYPE_KEYS: NightTypeKey[] = ["social", "open", "tournament", "team"];

/** The night type these switches amount to, or null when they match none ("Custom"). */
export function nightTypeOf(flags: NightTypeFlags): NightTypeKey | null {
  return (
    NIGHT_TYPE_KEYS.find((k) => {
      const t = NIGHT_TYPES[k];
      return t.format === flags.format && t.beginnerCourt === flags.beginnerCourt && t.competitiveSitouts === flags.competitiveSitouts && t.fixedTeams === flags.fixedTeams;
    }) ?? null
  );
}

/** The switches a night type sets. */
export function flagsOf(key: NightTypeKey): NightTypeFlags {
  const { format, beginnerCourt, competitiveSitouts, fixedTeams } = NIGHT_TYPES[key];
  return { format, beginnerCourt, competitiveSitouts, fixedTeams };
}
