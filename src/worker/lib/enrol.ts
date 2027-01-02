import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Context } from "hono";
import { parseGender } from "../../shared/genders";
import type { Gender } from "../../shared/genders";
import { NEWBIE, isNewbie, normalizeLevel } from "../../shared/levels";
import { newbieSpotsLeft } from "../../shared/newbieCap";
import { partnerIn } from "../../shared/teamNight";
import { isTestPlayerName } from "../../shared/testPlayers";
import type { PlayerStatus } from "../../shared/types";
import { groupMembers, sessionPlayers } from "../db/schema";
import { inBackground } from "../routes/context";
import type { ApiCtx } from "../routes/context";
import { inviterOf, teamUp } from "../routes/partners";
import type { DB, SessionRow } from "./detail";
import { keepBeginnerGame } from "./engine";
import { emailAboutNight } from "./nightEmails";
import { loadRoster } from "./teams";
import { newId, now } from "./util";

/** The gender a player last gave, so they don't answer every session. */
export async function rememberedGender(db: DB, userId: string): Promise<Gender | null> {
  const [row] = await db
    .select({ gender: sessionPlayers.gender })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.userId, userId), isNotNull(sessionPlayers.gender)))
    .orderBy(desc(sessionPlayers.joinedAt))
    .limit(1);
  return parseGender(row?.gender);
}

/** The level a player last had (their own or the organizer's rating), so they don't answer every session. */
export async function rememberedLevel(db: DB, userId: string): Promise<number | null> {
  const [row] = await db
    .select({ level: sessionPlayers.level })
    .from(sessionPlayers)
    .where(and(eq(sessionPlayers.userId, userId), isNotNull(sessionPlayers.level)))
    .orderBy(desc(sessionPlayers.joinedAt))
    .limit(1);
  return normalizeLevel(row?.level);
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
const firstName = (s: string) => norm(s).split(" ")[0] ?? "";

/**
 * Organizers often pre-add people by first name ("Daniel"), then the same
 * person joins with an account ("Daniel Bogatin"). If exactly one unclaimed
 * guest matches the account's name, the guest entry becomes theirs instead of
 * a duplicate. Ambiguous cases ("Brandon P" and "Brandon P2") are left for the
 * organizer's merge button.
 */
function claimableGuest<T extends { userId: string | null; guestName: string | null; status: string }>(
  players: T[],
  userName: string | null | undefined,
): T | null {
  if (!userName) return null;
  // Stand-ins from a dry run ("Test-Jessica") are never somebody's entry.
  const guests = players.filter((p) => !p.userId && p.guestName && p.status !== "dropped" && !isTestPlayerName(p.guestName));
  const exact = guests.filter((p) => norm(p.guestName!) === norm(userName));
  if (exact.length === 1) return exact[0];
  const byFirst = guests.filter((p) => firstName(p.guestName!) === firstName(userName));
  return byFirst.length === 1 ? byFirst[0] : null;
}

export interface EnrolOptions {
  /** What they picked for this night; the profile is the default. */
  gender?: Gender | null;
  level?: number | null;
  /** A friend's partner link they came with. */
  partnerCode?: unknown;
  /** When they signed up, which is their place in line: for a request, when they asked. */
  joinedAt?: number;
  /** On the waitlist even if there's room: the organizer's choice. */
  waitlist?: boolean;
  /** The organizer said yes to a request. */
  approved?: boolean;
}

/**
 * Put an account on a night's roster: in, or on the waitlist when it's full.
 * Joining from the link and an approved request both end up here.
 */
export async function enrol(
  c: Context<ApiCtx>,
  session: SessionRow,
  person: { id: string; name: string; gender: string | null; level: number | null },
  o: EnrolOptions,
): Promise<{ playerId: string; status: PlayerStatus }> {
  const db = c.get("db");
  const playing = ["checkin", "active"].includes(session.status);
  const here = playing;
  const joinedAt = o.joinedAt ?? now();

  const players = await db
    .select()
    .from(sessionPlayers)
    .where(eq(sessionPlayers.sessionId, session.id));
  const taken = players.filter((p) => p.status === "confirmed" || p.status === "checked_in").length;
  const existing = players.find((p) => p.userId === person.id);
  // "You're in", or their place in line. Someone joining a game that's on is at the courts already.
  // An approved player hears it from whoever approved them (lib/spotNews.ts).
  const emailThem = (playerId: string, status: string) => {
    if (!playing && (status === "waitlist" || !o.approved)) inBackground(c, emailAboutNight(c.env, db, session.id, status === "waitlist" ? "waitlisted" : "signed_up", [playerId]));
  };
  // Signed up with a friend's partner link: tapping it is their yes, sending it was the friend's.
  const pairUp = async (playerId: string) => {
    if (!session.fixedTeams || session.status !== "open") return;
    const roster = await loadRoster(db, session.id);
    const from = inviterOf(roster, o.partnerCode);
    const me = roster.find((p) => p.id === playerId);
    if (from && me && from.id !== me.id && !partnerIn(roster, from) && !partnerIn(roster, me)) await teamUp(c, session, roster, from.id, me.id, [from.id]);
  };
  // The profile is the default for every night; the join page can still override for this one.
  const gender = o.gender ?? parseGender(person.gender) ?? (await rememberedGender(db, person.id));
  const level = o.level ?? normalizeLevel(existing?.level) ?? normalizeLevel(person.level) ?? (await rememberedLevel(db, person.id));
  // The newbie cap: once the newbie places are gone, a Newbie signing up waits like anyone on a full night.
  const newbiesFull = (existing?.newbie || isNewbie(level)) && newbieSpotsLeft(session, players) === 0;
  const target: PlayerStatus = o.waitlist || taken >= session.maxPlayers || newbiesFull ? "waitlist" : here ? "checked_in" : "confirmed";
  const checkedInAt = target === "checked_in" ? now() : null;

  if (existing) {
    const changes: Partial<typeof sessionPlayers.$inferInsert> = {};
    if (existing.status === "dropped") {
      Object.assign(changes, { status: target, joinedAt, checkedInAt });
    } else if (existing.status === "confirmed" && here) {
      Object.assign(changes, { status: "checked_in", checkedInAt: now() });
    }
    if (o.gender != null) changes.gender = o.gender;
    if (o.level != null) changes.level = o.level;
    if (Object.keys(changes).length > 0) {
      await db.update(sessionPlayers).set(changes).where(eq(sessionPlayers.id, existing.id));
    }
    await pairUp(existing.id);
    if (changes.status) emailThem(existing.id, changes.status);
    return { playerId: existing.id, status: (changes.status ?? existing.status) as PlayerStatus };
  }

  const guest = o.waitlist ? null : claimableGuest(players, person.name);
  if (guest) {
    // The organizer already added this person by name — take that entry over.
    const status = here && guest.status === "confirmed" ? "checked_in" : guest.status;
    await db
      .update(sessionPlayers)
      .set({
        userId: person.id,
        guestName: null,
        status,
        checkedInAt: status === "checked_in" ? (guest.checkedInAt ?? now()) : guest.checkedInAt,
        gender: parseGender(guest.gender) ?? gender,
        // A level the organizer already gave this guest wins over the player's own.
        level: guest.newbie ? NEWBIE : (normalizeLevel(guest.level) ?? level),
        // A self-declared Newbie arrives tagged for the beginner court (the organizer's tag stays if already set).
        newbie: guest.newbie || isNewbie(normalizeLevel(guest.level) ?? level),
      })
      .where(eq(sessionPlayers.id, guest.id));
    await pairUp(guest.id);
    emailThem(guest.id, status);
    return { playerId: guest.id, status: status as PlayerStatus };
  }

  const playerId = newId();
  await db.insert(sessionPlayers).values({
    id: playerId,
    sessionId: session.id,
    userId: person.id,
    guestName: null,
    status: target,
    joinedAt,
    checkedInAt,
    gender,
    level,
    // A self-declared Newbie arrives tagged for the beginner court; the organizer can untag them.
    newbie: isNewbie(level),
  });
  // A fourth newbie arriving is what the beginner court was waiting for.
  if (isNewbie(level)) await keepBeginnerGame(db, session);

  // Joining a session makes you part of its group (recurring-group model, plan §18).
  const [membership] = await db
    .select()
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, session.groupId), eq(groupMembers.userId, person.id)))
    .limit(1);
  if (!membership) {
    await db.insert(groupMembers).values({
      id: newId(),
      groupId: session.groupId,
      userId: person.id,
      role: "member",
      createdAt: now(),
    });
  }
  await pairUp(playerId);
  emailThem(playerId, target);
  return { playerId, status: target };
}
