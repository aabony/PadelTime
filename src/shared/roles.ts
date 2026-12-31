// What an account may do. Everyone starts as a player; an admin upgrades them.
// Each role includes the one before it: an organizer still plays, and an admin
// is an organizer too.

export type Role = "player" | "organizer" | "admin";

export interface RoleFlags {
  /** May create nights, run the ones they created, and be paid for them. */
  isOrganizer: boolean;
  /** Runs every night, and sees and edits every member. */
  isAdmin: boolean;
}

export const ROLES: { value: Role; label: string; can: string }[] = [
  { value: "player", label: "Player", can: "Signs up for nights and plays." },
  {
    value: "organizer",
    label: "Organizer",
    can: "Also creates nights, runs their own, and gets paid to their own Venmo or Zelle. Sees the phone numbers of players on their nights, but not the Members page.",
  },
  {
    value: "admin",
    label: "Admin",
    can: "Also runs everyone's nights, sees every member's details (phone, email, birthday, Instagram), and can change roles.",
  },
];

export const roleOf = (f: RoleFlags): Role => (f.isAdmin ? "admin" : f.isOrganizer ? "organizer" : "player");

export const flagsOf = (role: Role): RoleFlags => ({ isOrganizer: role !== "player", isAdmin: role === "admin" });

export const roleLabel = (role: Role): string => ROLES.find((r) => r.value === role)!.label;

export const parseRole = (v: unknown): Role | null => ROLES.find((r) => r.value === v)?.value ?? null;

/** Roles that can't be changed on the Members page: your own (you could lock yourself out), and admins set in the app's settings. */
export type RoleLock = "self" | "settings";

export function roleLock(o: { isSelf: boolean; inAdminEmails: boolean }): RoleLock | null {
  return o.isSelf ? "self" : o.inAdminEmails ? "settings" : null;
}

export const ROLE_LOCK_REASON: Record<RoleLock, string> = {
  self: "You can't change your own role.",
  settings: "This account is always an admin. That's set in the app's settings.",
};
