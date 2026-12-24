import type { DrizzleD1Database } from "drizzle-orm/d1";
import type * as schema from "../db/schema";
import type { ActivateQuestion } from "../../shared/activate";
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
  /** Address of their profile photo, or null. */
  photo: string | null;
  /** May create and run tournaments (ADMIN_EMAILS or the is_admin column). */
  isAdmin: boolean;
  /** Profile questions they have been shown already (src/shared/activate.ts). */
  asked: ActivateQuestion[];
}

export type ApiCtx = {
  Bindings: Env;
  Variables: {
    db: DrizzleD1Database<typeof schema>;
    user: AuthedUser | null;
  };
};
