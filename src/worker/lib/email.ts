import type { Env } from "../env";
import { codeBox, emailPage, heading, paragraph, smallPrint } from "./emailLayout";

/** How long one attempt may take before it's abandoned and retried. */
const ATTEMPT_TIMEOUT_MS = 8000;
/** A busy sign-up moment (everyone registering at once) can hit the provider's rate limit: retry rather than drop the code. */
const MAX_ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Provider {
  name: string;
  url: string;
  key: string;
  /** Each service only sends from a domain verified with it. */
  from: string;
  /** Fields only this service understands. */
  extra?: Record<string, unknown>;
}

/** Nightmail first, Resend as the backup. Whichever has a key. */
function providersFor(env: Env): Provider[] {
  const list: Provider[] = [];
  if (env.NIGHTMAIL_API_KEY) {
    list.push({
      name: "Nightmail",
      url: "https://nightmail.dev/v1/emails/send",
      key: env.NIGHTMAIL_API_KEY,
      from: env.MAIL_FROM || "BH Padel <login@bhpadel.app>",
      extra: { tracking: false }, // codes and notes about a night need no open or click tracking
    });
  }
  if (env.RESEND_API_KEY) {
    list.push({
      name: "Resend",
      url: "https://api.resend.com/emails",
      key: env.RESEND_API_KEY,
      from: env.RESEND_MAIL_FROM || "BH Padel <onboarding@resend.dev>",
    });
  }
  return list;
}

export interface EmailContent {
  subject: string;
  text: string;
  html: string;
}

/** Why a code is being emailed: to sign in, or to confirm an address someone added to their profile. */
export type CodeUse = "sign-in" | "confirm-email";

const CODE_COPY: Record<CodeUse, { title: string; intro: string; ignore: string; reason: string }> = {
  "sign-in": {
    title: "Your sign-in code",
    intro: "Type this into BH Padel to sign in.",
    ignore: "If you didn't ask to sign in, you can ignore this email.",
    reason: "You got this because someone entered this address to sign in.",
  },
  "confirm-email": {
    title: "Confirm your email",
    intro: "Type this code into BH Padel to add this email to your profile. You can then sign in with it too.",
    ignore: "If you didn't add this email, you can ignore this message.",
    reason: "You got this because someone added this address to a BH Padel profile.",
  },
};

/** Subject, plain text and HTML of a code email. The code comes first in the subject, so it shows in a notification. */
export function codeEmail(code: string, use: CodeUse, appUrl: string): EmailContent {
  const copy = CODE_COPY[use];
  const safety = `It works for 10 minutes. Never share it: we'll never ask you for it. ${copy.ignore}`;
  return {
    subject: `${code} is your BH Padel code`,
    text: `Your BH Padel code is ${code}.\n\n${copy.intro}\n\n${safety}\n\nBH Padel, Miami\n${appUrl}`,
    html: emailPage({
      appUrl,
      title: copy.title,
      preview: `Your BH Padel code is ${code}. It works for 10 minutes.`,
      body: heading(copy.title) + paragraph(copy.intro) + codeBox(code) + smallPrint(safety),
      reason: copy.reason,
    }),
  };
}

// Transactional email over HTTPS (no SMTP needed on Workers).
// Without an API key (local dev) the code is logged instead — pair with
// DEV_MODE=1 and GET /api/dev/otp for automated tests.
//
// Every attempt has a timeout, and rate limits (429), provider errors (5xx)
// and network failures are retried with a short backoff. If the first service
// still won't take it (down, daily limit, no credit), the next one gets it.
// Runs in the background (see makeAuth), so the person isn't kept waiting.
export async function sendOtpEmail(env: Env, email: string, otp: string, use: CodeUse = "sign-in", fetcher: typeof fetch = fetch): Promise<void> {
  if (providersFor(env).length === 0) {
    console.log(`[dev] sign-in code for ${email}: ${otp}`);
    return;
  }
  if (!(await deliver(env, email, codeEmail(otp, use, env.APP_URL || "https://bhpadel.app"), fetcher))) {
    throw new Error("Could not send the sign-in code email");
  }
}

/** Send one email through the first service that takes it. False when none did (each failure is logged). */
export async function deliver(env: Env, to: string, content: EmailContent, fetcher: typeof fetch = fetch): Promise<boolean> {
  const providers = providersFor(env);
  if (providers.length === 0) {
    console.log(`[dev] email to ${to}: ${content.subject}`);
    return true;
  }
  for (const provider of providers) {
    if (await sendVia(provider, { to: [to], ...content }, fetcher)) return true;
  }
  return false;
}

/** True once the service has accepted the email. */
async function sendVia(provider: Provider, message: Record<string, unknown>, fetcher: typeof fetch): Promise<boolean> {
  const body = JSON.stringify({ from: provider.from, ...message, ...provider.extra });
  // The same key on every attempt, so a retry after a timeout can't deliver the code twice.
  const idempotencyKey = crypto.randomUUID();

  let lastProblem = "";
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    let wait = 400 * attempt;
    try {
      const res = await fetcher(provider.url, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${provider.key}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body,
        signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
      });
      if (res.ok) return true;
      lastProblem = `${res.status} ${await res.text().catch(() => "")}`;
      // Anything but a rate limit or a provider hiccup won't get better on a retry (bad address, bad key).
      if (res.status !== 429 && res.status < 500) break;
      const retryAfter = Number(res.headers.get("retry-after"));
      if (Number.isFinite(retryAfter) && retryAfter > 0) wait = Math.min(retryAfter * 1000, 3000);
    } catch (e) {
      lastProblem = String((e as Error)?.message ?? e); // timeout or network failure
    }
    if (attempt < MAX_ATTEMPTS) await sleep(wait);
  }
  console.error(`${provider.name} send failed:`, lastProblem);
  return false;
}
