import type { Context } from "hono";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../db/schema";
import type { ActivateQuestion } from "../../shared/activate";
import type { NotifyPrefs } from "../../shared/notify";
import type { ProfileExtras } from "../../shared/profileExtras";
import type { StoredProfile } from "../../shared/profile";
import type { Env } from "../env";

/** The signed-in user, read fresh from D1 on every API request (routes/index.ts). */
export interface AuthedUser extends StoredProfile, ProfileExtras {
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
  /** May create nights and run their own. Always true for an admin. */
  isOrganizer: boolean;
  /** Runs every night and manages members (ADMIN_EMAILS or the is_admin column). */
  isAdmin: boolean;
  /** What they let us send them (src/shared/notify.ts). */
  notify: NotifyPrefs;
  /** Profile questions they have been shown already (src/shared/activate.ts). */
  asked: ActivateQuestion[];
}

/** Let work finish after the response: messages never hold up the person who caused them. */
export function inBackground(c: Context<ApiCtx>, work: Promise<unknown>): void {
  try {
    c.executionCtx.waitUntil(work);
  } catch {
    // No execution context (tests): let it run on its own.
  }
}

export type ApiCtx = {
  Bindings: Env;
  Variables: {
    db: DrizzleD1Database<typeof schema>;
    user: AuthedUser | null;
  };
};
