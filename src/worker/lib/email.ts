import type { Env } from "../env";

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

/**
 * Whichever services have a key, in the order to try them: EMAIL_FIRST, then
 * the other as backup. The backup only helps when the first one refuses an
 * email. One it accepts and then delivers late can outlive the code.
 */
function providersFor(env: Env): Provider[] {
  const list: Provider[] = [];
  if (env.NIGHTMAIL_API_KEY) {
    list.push({
      name: "Nightmail",
      url: "https://nightmail.dev/v1/emails/send",
      key: env.NIGHTMAIL_API_KEY,
      from: env.MAIL_FROM || "BH Padel <login@bhpadel.app>",
      extra: { tracking: false }, // a sign-in code needs no open or click tracking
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
  // Stable sort: only the chosen service moves to the front.
  const first = env.EMAIL_FIRST?.toLowerCase();
  return list.sort((a, b) => Number(b.name.toLowerCase() === first) - Number(a.name.toLowerCase() === first));
}

// Transactional email over HTTPS (no SMTP needed on Workers).
// Without an API key (local dev) the code is logged instead — pair with
// DEV_MODE=1 and GET /api/dev/otp for automated tests.
//
// Every attempt has a timeout, and rate limits (429), provider errors (5xx)
// and network failures are retried with a short backoff. If the first service
// still won't take it (down, daily limit, no credit), the next one gets it.
// Runs in the background (see makeAuth), so the person isn't kept waiting.
export async function sendOtpEmail(env: Env, email: string, otp: string, fetcher: typeof fetch = fetch): Promise<void> {
  const providers = providersFor(env);
  if (providers.length === 0) {
    console.log(`[dev] sign-in code for ${email}: ${otp}`);
    return;
  }
  const message = {
    to: [email],
    subject: `${otp} is your BH Padel code`,
    text: `Your BH Padel code is ${otp}. It expires in 10 minutes.\n\nIf you didn't request this, you can ignore this email.`,
    html: `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:420px;margin:0 auto;padding:24px">
  <p style="font-size:18px;font-weight:800;margin:0 0 16px">BH <span style="color:#2f5bff">Padel</span></p>
  <p style="font-size:14px;color:#3f3f46;margin:0 0 8px">Your code:</p>
  <p style="font-size:36px;font-weight:800;letter-spacing:8px;margin:0 0 16px">${otp}</p>
  <p style="font-size:12px;color:#71717a;margin:0">Expires in 10 minutes. If you didn't request this, ignore this email.</p>
</div>`,
  };
  for (const provider of providers) {
    if (await sendVia(provider, message, fetcher)) return;
  }
  throw new Error("Could not send the sign-in code email");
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
