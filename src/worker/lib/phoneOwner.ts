import { and, eq, ne } from "drizzle-orm";
import { user } from "../db/schema";
import type { DB } from "./detail";

/**
 * Does another account already have this number? A phone signs in to the one
 * account that has it on its profile, so two accounts must never share one:
 * the second would be unreachable by phone, or worse, catch the first
 * player's sign-ins.
 */
export async function phoneTakenByAnother(db: DB, phone: string | null, userId: string): Promise<boolean> {
  if (!phone) return false;
  const [other] = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.phone, phone), ne(user.id, userId)))
    .limit(1);
  return !!other;
}

export const PHONE_TAKEN = "That number is already on another player's account. Sign in with it instead, or ask the organizer to sort it out.";
