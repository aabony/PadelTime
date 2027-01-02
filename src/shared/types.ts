// Shared API contract between the Worker and the web client.
import type { MyRequest, WhatsappCheck, RequestRow } from "./joinRequests";
import type { CrowdFace, StandbyRow } from "./crowd";
import type { ActivateQuestion } from "./activate";
import type { StoredProfile } from "./profile";
import type { NotifyPrefs } from "./notify";
import type { ProfileExtras } from "./profileExtras";
import type { FinalPlace, TeamFinals } from "./teamNight";
import type { MyPayment, NightPrices, PaymentStatus } from "./payments";

export type SessionStatus = "draft" | "open" | "checkin" | "active" | "complete" | "cancelled";
export type PlayerStatus = "confirmed" | "waitlist" | "checked_in" | "dropped";
// "skipped": a beginner-court game the organizer moved on from without a score — played, counted for the
// rotation, but no result.
export type MatchStatus = "pending" | "submitted" | "disputed" | "confirmed" | "skipped";
export type FormatKey = "americano" | "mexicano";
export type GroupRole = "organizer" | "member";

export interface UserInfo extends StoredProfile, ProfileExtras {
  id: string;
  name: string;
  email: string;
  /** They typed in a code sent to it. */
  emailVerified: boolean;
  phoneVerified: boolean;
  /** They tapped the link emailed to the address they have now, so emails about new games may go there. */
  gameEmailConfirmed: boolean;
  /** Address of their profile photo, or null. */
  photo: string | null;
  /** May create nights and run their own (src/shared/roles.ts). Always true for an admin. */
  isOrganizer: boolean;
  /** Runs every night and manages members. */
  isAdmin: boolean;
  /** Every required profile field is filled in (src/shared/profile.ts). */
  profileComplete: boolean;
  /** What they let us send them, and how: only what they changed (src/shared/notify.ts). */
  notify: NotifyPrefs;
  /** Profile questions they have been shown already, answered or skipped (src/shared/activate.ts). */
  asked: ActivateQuestion[];
}

export interface GroupSummary {
  id: string;
  name: string;
  role: GroupRole;
  memberCount: number;
  /** The user's own auto-created crew — hidden from crew lists. */
  isPersonal: boolean;
}

export interface SessionSummary {
  id: string;
  groupId: string;
  groupName: string;
  groupIsPersonal: boolean;
  name: string;
  status: SessionStatus;
  startsAt: number | null;
  durationMin: number | null;
  venue: string | null;
  format: FormatKey;
  courts: number;
  maxPlayers: number;
  pointsPerMatch: number;
  /** The rest of the setup, so the next night can start from it. */
  courtLabels: string | null;
  beginnerCourt: boolean;
  competitiveSitouts: boolean;
  fixedTeams: boolean;
  groupByLevel: boolean;
  teamFinals: TeamFinals;
  inviteCode: string;
  confirmedCount: number;
  winnerName?: string | null;
  /** Where the person asking stands on this night; null when they never signed up. */
  myStatus: PlayerStatus | null;
  /** The organizer approves each player first. */
  approval: boolean;
  /** My request to join, while it's waiting or was declined. */
  myRequest: MyRequest | null;
  /** Requests waiting for an answer, for whoever runs the night; 0 for everyone else. */
  pendingRequests: number;
}

export interface MeResponse {
  user: UserInfo;
  groups: GroupSummary[];
  sessions: SessionSummary[];
}

export interface GroupMemberRow {
  userId: string;
  name: string;
  role: GroupRole;
  joinedAt: number;
}

export interface GroupDetail {
  id: string;
  name: string;
  myRole: GroupRole;
  members: GroupMemberRow[];
  sessions: SessionSummary[];
}

export interface PlayerRow {
  id: string; // session_player id — this is the id used everywhere in rounds/matches/standings
  name: string;
  userId: string | null;
  isGuest: boolean;
  status: PlayerStatus;
  byes: number;
  checkedInAt: number | null;
  joinedAt: number;
  /** "woman" | "man" | null — used by the mixed-pairs option. */
  gender: "woman" | "man" | null;
  /** Level (1 newbie, 2 beginner, 3 intermediate, 4 advanced). Only ever sent to the organizer; null for everyone else. */
  level: number | null;
  /** Fixed partner's session_player id when the session keeps teams together. */
  partnerId: string | null;
  /** Organizer-tagged newbie: plays the beginner court. Only ever sent to the organizer. */
  newbie: boolean;
  /** The round they're sitting out by choice, back in for the one after. Only ever sent to the organizer. */
  awayRound?: number | null;
  /** Team nights: who they've asked to be their partner. Sent to the organizer and to themselves. */
  askedId: string | null;
  /** Team nights: the odd one out, first in when someone is missing. Sent to the organizer and to themselves. */
  sub: boolean;
  /** The team whose points they carry on, when a player in it was replaced (a team row's id in the standings). */
  teamKey: string | null;
  /** They still owe for the night. Only ever sent to the organizer. */
  owes?: boolean;
  /** From the player's profile, organizer only (null for guests and for everyone else's view). */
  playtomicLevel: number | null;
  phone: string | null;
  /** Address of their profile photo, for the night's players and admins (none for guests). */
  photo?: string | null;
  /** Address of their profile (src/shared/playerPage.ts); none for guests. Only sent to someone signed in. */
  page?: string | null;
}

export interface MatchRow {
  id: string;
  roundId: string;
  court: number;
  a: [string, string]; // team A session_player ids
  b: [string, string]; // team B session_player ids
  scoreA: number | null;
  scoreB: number | null;
  status: MatchStatus;
  submittedBy: string | null; // session_player id
  /** When the score became final (ms). Lets the court board tell a court that has just come free. */
  confirmedAt?: number | null;
  /** Team nights: the team this side plays for, when it isn't simply its two players. */
  teamA?: string | null;
  teamB?: string | null;
  /** Filling in for this game only: it counts for the team, not for them. */
  fillIns?: string[];
}

export interface RoundRow {
  id: string;
  number: number;
  /** When the round was dealt — consecutive rounds give real match durations. */
  createdAt: number;
  byes: string[]; // session_player ids
  matches: MatchRow[];
  complete: boolean; // all matches confirmed
  /**
   * Which sequence the round belongs to: the tournament's main rounds, or the
   * beginner court's own games (numbered 1, 2, 3… on their own). Absent or
   * null on rounds dealt before the two were separate. On a team night the
   * finals, and the games for fun next to them, are sequences of their own too.
   */
  track?: "main" | "beginner" | "finals" | "fun" | null;
}

export interface StandingRow {
  playerId: string;
  name: string;
  points: number;
  against: number;
  diff: number;
  wins: number;
  losses: number;
  ties: number;
  played: number;
  byes: number;
  /** Has at least half as many games as the busiest player, so counts in the ranking. */
  ranked: boolean;
  /** Team rows (keep teams together): the two players' ids; playerId is then the team key. */
  members?: string[];
  /** Team rows: "Sam's sub: Josh", when someone was replaced and the team kept its points. */
  subNote?: string;
}

/** Prices are only sent to the organizer (null for everyone else, and on a free night). */
export interface SessionDetail extends NightPrices {
  id: string;
  groupId: string;
  groupName: string;
  groupIsPersonal: boolean;
  name: string;
  venue: string | null;
  startsAt: number | null;
  durationMin: number | null;
  status: SessionStatus;
  format: FormatKey;
  courts: number;
  /** The rented courts' names, e.g. ["3", "4"]; empty = Court 1..n. */
  courtLabels: string[];
  maxPlayers: number;
  pointsPerMatch: number;
  /** Every team is one woman + one man whenever the numbers allow. */
  mixedPairs: boolean;
  /** Group players by playing level (organizer-set levels). */
  groupByLevel: boolean;
  /** Keep teams together: partners play the whole night as a pair. */
  fixedTeams: boolean;
  /** Beginner court: one court is reserved for organizer-tagged newbies. */
  beginnerCourt: boolean;
  /** Which court that is (1-based internal number; show it with courtLabel). */
  beginnerCourtNo: number;
  /** That court is a coached court: newbies train there with a coach instead of playing games. */
  beginnerCourtCoached: boolean;
  /** The newbie cap (null = no limit): a Newbie signing up past it goes on the waitlist. */
  maxNewbies: number | null;
  /** The coached court is in effect tonight: tagged newbies are out of the draw, and `newbie` is sent to everyone. */
  coachedActive: boolean;
  /** Competitive sit-outs: after the drop round, the bottom of the table sits. */
  competitiveSitouts: boolean;
  /** The drop: sit-outs rotate fairly up to this round; from the next one the table decides. */
  competitiveAfterRound: number;
  /** Finals are on: each round goes to the top of the table and everyone else sits. */
  finals: boolean;
  /** Team nights: how many teams play the finals after the ladder rounds (0 = none). `finals` says they've started. */
  teamFinals: TeamFinals;
  /** Ladder rounds before the finals; null without finals or court time. */
  ladderRounds: number | null;
  /** The finals' own rounds, and the games for fun on the other courts. */
  finalsRounds: RoundRow[];
  funRounds: RoundRow[];
  /** Who finished where, once the final has a score. */
  finalPlaces: FinalPlace[] | null;
  /** The beginner court is running tonight (toggle on, newbies checked in, enough players). */
  poolsActive: boolean;
  /** The automatic payment reminder: this many days before, 0 = not sent. */
  paymentRemindDays: number;
  /** What the viewer owes for a night with a price; null on a free night, on the waitlist, or off the roster. */
  myPayment: MyPayment | null;
  /** The organizer approves each player first. */
  approval: boolean;
  /** People asking to join also confirm that our WhatsApp messages reach them. */
  whatsappCheck: boolean;
  /** People who asked to join and aren't on the roster, first come first. Empty for everyone but the organizer. */
  requests: RequestRow[];
  inviteCode: string;
  myRole: "organizer" | "player" | "none";
  myPlayerId: string | null;
  players: PlayerRow[];
  rounds: RoundRow[];
  /** The beginner court's own games (Games mode), oldest first — a separate sequence that never holds up `rounds`. */
  beginnerRounds: RoundRow[];
  /** The ladder's table (everyone, or everyone but the newbies when the beginner court is on). */
  standings: StandingRow[];
  /** One row per team when the session keeps teams together. */
  teamStandings?: StandingRow[];
  /** The beginner court's own table (newbies, from their court-1 games) when the beginner court is on. */
  beginnerStandings?: StandingRow[];
  /** Move up / move down hints for the organizer. */
  nudges?: Nudge[];
  warnings: string[]; // populated for organizers only
  counts: { confirmed: number; waitlist: number; checkedIn: number };
  createdAt: number;
}

export interface JoinInfo {
  sessionId: string;
  name: string;
  groupName: string;
  venue: string | null;
  startsAt: number | null;
  durationMin: number | null;
  status: SessionStatus;
  format: FormatKey;
  courts: number;
  maxPlayers: number;
  pointsPerMatch: number;
  confirmedCount: number;
  waitlistCount: number;
  roundsPlayed: number;
  /** A sign-up night: not a game, its link asks people to sign up or check their profile. */
  profileNight: boolean;
  /** The organizer approves each player first. */
  approval: boolean;
  /** I'd go straight in even so: I run this night. */
  runsIt: boolean;
  /** My request to join, while it's waiting or was declined. */
  myRequest: MyRequest | null;
  /** While my request waits: do our WhatsApp messages reach me? */
  myWhatsapp: WhatsappCheck | null;
  myStatus: PlayerStatus | null;
  /** Signed in but hasn't finished the profile yet (null when signed out). */
  myProfileComplete: boolean | null;
  /** Gender on this session, or the one remembered from the last session played. */
  myGender: "woman" | "man" | null;
  /** Your level on this session (private to you and the organizer), or the one remembered from your last session. */
  myLevel: number | null;
  mixedPairs: boolean;
  /** Group players by playing level is on (players only ever see their own level). */
  groupByLevel: boolean;
  /** Keep teams together is on. */
  fixedTeams: boolean;
  /** Your fixed partner's name, if you have one. */
  myPartner: string | null;
  /** Finding a partner: null when the night doesn't keep teams together. */
  team: TeamInfo | null;
  /** The beginner court is on (newbies the organizer tags play the first court among themselves). */
  beginnerCourt: boolean;
  /** Newbie places still open; null when there's no cap. 0 = a Newbie signing up now goes on the waitlist. */
  newbieSpotsLeft: number | null;
  /** Competitive sit-outs are on (after the drop round, the bottom of the table sits). */
  competitiveSitouts: boolean;
  /** The night has a price. */
  charging: boolean;
  /** Your price; null on a free night, or when it depends on who you are and you're not signed in. */
  myPriceCents: number | null;
  /** Null until you're in. */
  myPaymentStatus: PaymentStatus | null;
  /** Who's playing, for people on the night only: null when you're not on it, or still owe for your place. */
  crowd: CrowdFace[] | null;
  /** The waitlist in order, for people on it only. */
  standby: StandbyRow[] | null;
}

/** Someone to play with, as the night's own people see them. */
export interface TeamFace extends CrowdFace {
  id: string;
}

export interface TeamInfo {
  finals: TeamFinals;
  /** Games each team gets before the finals, if the court time says ("3", "2–3"). */
  gamesEach: string | null;
  /** Teams with both players in. */
  teams: number;
  /** When whoever is still alone gets matched (ms); null with no date set. */
  matchBy: number | null;
  /** The partner link this page was opened with: who sent it, and whether they still need a partner. Null without one. */
  invite: { name: string; photo: string | null; open: boolean; mine: boolean } | null;
  /** The rest is for someone on the night. */
  me: {
    /** For my own partner link. */
    code: string;
    name: string;
    photo: string | null;
    partner: (TeamFace & { waiting: boolean }) | null;
    /** Who I've asked, waiting for an answer. */
    asked: TeamFace | null;
    askedMe: TeamFace[];
    /** Others without a partner, to ask. */
    looking: TeamFace[];
    /** My partner left, or the one I asked can't. */
    news: { kind: "left" | "declined"; name: string } | null;
    matchMe: boolean;
    sub: boolean;
    soloOk: boolean;
    /** My team's place on the waitlist, counting a pair as one. */
    place: number | null;
  } | null;
}

// Read-only public board (TV / court display) payload.
export interface ResultsData {
  name: string;
  groupName: string;
  status: SessionStatus;
  format: FormatKey;
  pointsPerMatch: number;
  courtLabels: string[];
  /** `page`: address of their profile, only for someone signed in. */
  players: { id: string; name: string; page?: string | null }[];
  rounds: RoundRow[];
  standings: StandingRow[];
  /** One row per team when the session keeps teams together. */
  teamStandings?: StandingRow[];
  teamFinals: TeamFinals;
  finalsRounds: RoundRow[];
  finalPlaces: FinalPlace[] | null;
  /** The beginner court's table when the session had one. */
  beginnerStandings?: StandingRow[];
}

export interface Nudge {
  playerId: string;
  kind: "up" | "down";
  reason: string;
  /** Part of a "the beginner court is the wrong size" suggestion: the card offers to move them all in one tap. */
  balance?: boolean;
}

export interface ApiError {
  error: string;
}

export const SESSION_STATUS_LABEL: Record<SessionStatus, string> = {
  draft: "Draft",
  open: "Open for signup",
  checkin: "Check-in",
  active: "Live",
  complete: "Finished",
  cancelled: "Cancelled",
};
