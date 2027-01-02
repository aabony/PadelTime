import { and, eq, isNull, lt, or } from "drizzle-orm";
import { user } from "../db/schema";
import type { Env } from "../env";
import { realEmail } from "../../shared/phone";
import type { DB } from "./detail";
import { deliver } from "./email";
import type { EmailContent } from "./email";
import { button, centered, emailPage, heading, paragraph, smallPrint } from "./emailLayout";
import { now } from "./util";

// Double opt-in for emails about new games: picking Email in the app sends one
// email with a link, and only a tap on it puts that address on the list. The
// link is signed for one account and one address, so nothing is stored for it
// and it stops working if they change their email.

const LINK_DAYS = 7;
const DAY_MS = 86_400_000;
/** Between two confirmation emails to the same person. */
const AGAIN_MS = 60_000;

const appUrlOf = (env: Env) => (env.APP_URL || "https://bhpadel.app").replace(/\/+$/, "");
const keyOf = (env: Env) =>
  crypto.subtle.importKey("raw", new TextEncoder().encode(env.BETTER_AUTH_SECRET || "insecure-dev-secret-change-me"), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
const signed = (id: string, until: string, email: string) => new TextEncoder().encode(`new-game-emails\n${id}\n${until}\n${email.toLowerCase()}`);

export async function optInToken(env: Env, id: string, email: string, at = now()): Promise<string> {
  const until = String(at + LINK_DAYS * DAY_MS);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await keyOf(env), signed(id, until, email)));
  return `${id}.${until}.${[...mac].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** The account a link is for, before anything about it is checked. */
export const tokenAccount = (token: string): string => token.split(".")[0];

export async function optInTokenValid(env: Env, token: string, email: string, at = now()): Promise<boolean> {
  const [id, until, hex, extra] = token.split(".");
  if (!id || extra !== undefined || !/^\d+$/.test(until ?? "") || !/^[0-9a-f]{64}$/.test(hex ?? "") || Number(until) < at) return false;
  const mac = Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify("HMAC", await keyOf(env), mac, signed(id, until, email));
}

export function optInEmail(first: string, link: string, appUrl: string): EmailContent {
  const title = first ? `One tap and you're in, ${first}` : "One tap and you're in";
  const intro = "Confirm your email and we'll let you know when a new BH Padel game opens, usually 1 or 2 emails a week.";
  const note = `The link works for ${LINK_DAYS} days. Didn't ask for this? Ignore it, and we won't email you about new games.`;
  return {
    subject: "Confirm your email for new game alerts",
    text: `${title}\n\n${intro}\n\nConfirm my email: ${link}\n\n${note}\n\nBH Padel, Miami\n${appUrl}`,
    html: emailPage({
      appUrl,
      title,
      preview: "Tap once to hear about new BH Padel games.",
      picture: { file: "email-confirm.png", height: 280 },
      body: centered(heading(title) + paragraph(intro) + button("Confirm my email", link) + smallPrint(note)),
      reason: "You got this because this address was picked for new game alerts on BH Padel.",
    }),
  };
}

/** Email them the link. False when they have no email, or one went out in the last minute. */
export async function sendOptIn(env: Env, db: DB, u: { id: string; email: string; firstName: string | null }): Promise<boolean> {
  const email = realEmail(u.email);
  if (!email) return false;
  const at = now();
  const mine = await db
    .update(user)
    .set({ gameEmailSentAt: at })
    .where(and(eq(user.id, u.id), or(isNull(user.gameEmailSentAt), lt(user.gameEmailSentAt, at - AGAIN_MS))))
    .returning({ id: user.id });
  if (mine.length === 0) return false;
  const link = `${appUrlOf(env)}/confirm-email?t=${await optInToken(env, u.id, email, at)}`;
  if (await deliver(env, email, optInEmail(u.firstName?.trim() ?? "", link, appUrlOf(env)))) return true;
  await db.update(user).set({ gameEmailSentAt: null }).where(eq(user.id, u.id)); // so they can ask again right away
  return false;
}

/** A tap on the link: their address is on the list. False when the link is old, or for another address. */
export async function confirmOptIn(env: Env, db: DB, token: string): Promise<boolean> {
  const [row] = await db.select().from(user).where(eq(user.id, tokenAccount(token))).limit(1);
  const email = realEmail(row?.email);
  if (!row || !email || !(await optInTokenValid(env, token, email))) return false;
  const at = now();
  await db
    .update(user)
    .set({ gameEmail: true, ...(row.gameEmail !== true && { gameEmailAt: at }), gameEmailFor: email.toLowerCase(), gameEmailConfirmedAt: at })
    .where(eq(user.id, row.id));
  return true;
}

/** They tapped the link sent to the address they have now. */
export const emailConfirmed = (row: { email: string; gameEmailFor: string | null }): boolean => row.gameEmailFor !== null && row.gameEmailFor === row.email.toLowerCase();
