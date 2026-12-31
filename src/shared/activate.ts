// "Activate your profile": the short run of steps a player with an existing
// account goes through, asking only for what their profile still lacks.
//
// To add a question: give it a key here, put it in a step, say in `needs` when
// it is unanswered, and draw it in src/client/components/ActivateDialog.tsx.
// Everyone who already went through the steps is then asked just that one.
import { realEmail } from "./phone";
import { namesFromLegacy, profileStage } from "./profile";
import type { UserInfo } from "./types";

export type ActivateQuestion = "contact" | "photo" | "instagram" | "name" | "gender" | "dob" | "heardFrom" | "level" | "tennis" | "sharing";
export type ActivateStepId = "contact" | "photo" | "about" | "game" | "sharing";

const STEPS: { id: ActivateStepId; questions: ActivateQuestion[] }[] = [
  { id: "contact", questions: ["contact"] },
  { id: "photo", questions: ["photo", "instagram"] },
  { id: "about", questions: ["name", "gender", "dob", "heardFrom"] },
  { id: "game", questions: ["level", "tennis"] },
  { id: "sharing", questions: ["sharing"] },
];

const REQUIRED: ActivateQuestion[] = ["contact", "name", "gender", "dob", "level"];
const ALL = STEPS.flatMap((s) => s.questions);

export const isRequired = (q: ActivateQuestion): boolean => REQUIRED.includes(q);

export interface ActivateStep {
  id: ActivateStepId;
  questions: ActivateQuestion[];
}

/** Signed in for the first time, with nothing known about them: they get the sign-up form instead. */
export function isNewcomer(u: UserInfo): boolean {
  return profileStage(u) === "new" && !namesFromLegacy(u.name, u.email).firstName;
}

export type Contact = "phone" | "email";

/**
 * The way in still to be confirmed with a code. Signing in confirms the one they used, so
 * this is the other one: missing, or put there by hand. Null once both are confirmed.
 */
export function contactToConfirm(u: Pick<UserInfo, "phone" | "phoneVerified" | "email" | "emailVerified">): Contact | null {
  if (!u.phone || !u.phoneVerified) return "phone";
  return !realEmail(u.email) || !u.emailVerified ? "email" : null;
}

function needs(u: UserInfo, q: ActivateQuestion): boolean {
  // An optional question is asked once: an answer or a skip both count.
  const unasked = !u.asked.includes(q);
  switch (q) {
    case "photo":
      return !u.photo && unasked;
    case "instagram":
      return !u.instagram && unasked;
    case "heardFrom":
      return !u.heardFrom && unasked;
    case "tennis":
      return u.playsTennis == null && unasked;
    case "sharing":
      // What other players may see. Until they've said so, a birthday or Instagram stays hidden.
      return (u.showBirthday == null || (!!u.instagram && u.showInstagram == null)) && unasked;
    case "name":
      // A name the organizer typed in is checked by its owner, once.
      return !u.firstName || !u.lastName || (profileStage(u) === "check" && unasked);
    case "contact":
      return contactToConfirm(u) !== null;
    case "gender":
      return !u.gender;
    case "dob":
      return !u.dob;
    case "level":
      return u.level == null;
  }
}

/** The steps this player still has to go through; none when there's nothing to ask. */
export function activateSteps(u: UserInfo, requiredOnly = false): ActivateStep[] {
  return STEPS.map((s) => ({ id: s.id, questions: s.questions.filter((q) => (!requiredOnly || isRequired(q)) && needs(u, q)) })).filter(
    (s) => s.questions.length > 0,
  );
}

/** Stored as "photo,tennis"; keys that no longer exist are dropped. */
export function parseAsked(stored: string | null | undefined): ActivateQuestion[] {
  const keys = (stored ?? "").split(",");
  return ALL.filter((q) => keys.includes(q));
}

/** What to store once `more` have been shown too; null when there's nothing. */
export function addAsked(stored: ActivateQuestion[], more: unknown): string | null {
  const keys = Array.isArray(more) ? more : [];
  return ALL.filter((q) => stored.includes(q) || keys.includes(q)).join(",") || null;
}
