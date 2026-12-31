import { eq } from "drizzle-orm";
import type { AccountCheck, Contact } from "../../shared/contact";
import { user } from "../db/schema";
import type { Env } from "../env";
import type { DB } from "./detail";

// "Do we know this number or email?", asked before the code so a new person sees
// "Create new account". It answers for anyone who asks, so it says nothing but yes
// or no, and only a few times per visitor: after that the answer is "unknown" and
// signing in carries on without it. Nobody is ever locked out by this limit.

const HOUR = 60 * 60 * 1000;
export const CHECK_LIMITS = [
  { name: "hour", ms: HOUR, max: 20 },
  { name: "day", ms: 24 * HOUR, max: 60 },
] as const;

/** One visitor: an IPv4 address, or an IPv6 home network (its first four groups), which holds endless addresses. */
export function visitorNetwork(ip: string): string {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups
    .slice(0, 4)
    .map((g) => g.replace(/^0+(?=.)/, ""))
    .join(":");
}

/** Addresses are only kept scrambled, and for a day. */
async function scramble(secret: string, text: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${secret}|${text}`));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Counts this check, and says whether the visitor still had one left. */
async function mayCheck(env: Env, ip: string, at: number): Promise<boolean> {
  const visitor = await scramble(env.BETTER_AUTH_SECRET ?? "", visitorNetwork(ip));
  const counts = await env.DB.batch<{ checks: number }>([
    ...CHECK_LIMITS.map((l) =>
      env.DB.prepare(
        "INSERT INTO sign_in_checks (id, since, checks) VALUES (?1, ?2, 1) ON CONFLICT (id) DO UPDATE SET checks = CASE WHEN since <= ?3 THEN 1 ELSE checks + 1 END, since = CASE WHEN since <= ?3 THEN ?2 ELSE since END RETURNING checks",
      ).bind(`${l.name}:${visitor}`, at, at - l.ms),
    ),
    env.DB.prepare("DELETE FROM sign_in_checks WHERE since <= ?1").bind(at - 24 * HOUR),
  ]);
  return CHECK_LIMITS.every((l, i) => (counts[i].results[0]?.checks ?? Infinity) <= l.max);
}

export async function checkAccount(env: Env, db: DB, contact: Contact, ip: string, at = Date.now()): Promise<AccountCheck> {
  if (!(await mayCheck(env, ip, at))) return "unknown";
  const [row] = await db
    .select({ id: user.id })
    .from(user)
    .where(contact.via === "phone" ? eq(user.phone, contact.value) : eq(user.email, contact.value))
    .limit(1);
  return row ? "found" : "new";
}
