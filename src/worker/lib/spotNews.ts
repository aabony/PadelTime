import type { Env } from "../env";
import type { DB } from "./detail";
import { textAboutSpot } from "./gameTexts";
import { notifyApproved } from "./joinRequests";
import { emailAboutNight } from "./nightEmails";
import { notifyOffWaitlist } from "./whatsapp";

/**
 * "You're approved" or "a spot opened": on WhatsApp, and by SMS to who asked for that.
 * Email is only the backup, for whoever neither of those reached. Nothing here throws.
 */
export async function tellAboutSpot(env: Env, db: DB, sessionId: string, kind: "approved" | "off_waitlist", playerIds: string[], appUrl: string, fetcher: typeof fetch = fetch): Promise<void> {
  if (playerIds.length === 0) return;
  const [messaged, texted] = await Promise.all([
    kind === "approved" ? notifyApproved(env, db, sessionId, playerIds, appUrl, fetcher) : notifyOffWaitlist(env, db, sessionId, playerIds, appUrl, fetcher),
    textAboutSpot(env, db, sessionId, kind, playerIds, fetcher),
  ]);
  await emailAboutNight(env, db, sessionId, kind, playerIds.filter((id) => !messaged.has(id) && !texted.has(id)), fetcher);
}
