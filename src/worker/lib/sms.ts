import type { Env } from "../env";

// Sign-in codes by text message, through Twilio Verify. Verify makes and checks
// the code itself, so the app never sees it: `startPhoneVerification` asks
// Twilio to text a code, `checkPhoneVerification` asks whether the code the
// player typed is right. Verify-only traffic doesn't need A2P 10DLC carrier
// registration, so this works as soon as the Twilio account is set up.
//
// Without Twilio credentials (local dev, tests) Better Auth's own code is used
// instead and logged — pair with DEV_MODE=1 and GET /api/dev/otp?phone=….

const VERIFY_API = "https://verify.twilio.com/v2/Services";
const ATTEMPT_TIMEOUT_MS = 8000;

export interface TwilioVerifyConfig {
  accountSid: string;
  authToken: string;
  serviceSid: string;
}

/** The Twilio Verify settings, or null when any of the three secrets is missing. */
export function twilioVerifyConfig(env: Env): TwilioVerifyConfig | null {
  const accountSid = env.TWILIO_ACCOUNT_SID?.trim();
  const authToken = env.TWILIO_AUTH_TOKEN?.trim();
  const serviceSid = env.TWILIO_VERIFY_SERVICE_SID?.trim();
  return accountSid && authToken && serviceSid ? { accountSid, authToken, serviceSid } : null;
}

function request(config: TwilioVerifyConfig, path: string, fields: Record<string, string>, fetcher: typeof fetch) {
  return fetcher(`${VERIFY_API}/${encodeURIComponent(config.serviceSid)}/${path}`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${btoa(`${config.accountSid}:${config.authToken}`)}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(fields).toString(),
    signal: AbortSignal.timeout(ATTEMPT_TIMEOUT_MS),
  });
}

/** Ask Twilio to text a sign-in code to `phone` ("+15125550123"). Throws if Twilio refuses. */
export async function startPhoneVerification(config: TwilioVerifyConfig, phone: string, fetcher: typeof fetch = fetch): Promise<void> {
  const res = await request(config, "Verifications", { To: phone, Channel: "sms" }, fetcher);
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Twilio Verify refused the code for ${phone}: ${res.status} ${detail}`);
  }
}

/**
 * Is `code` the one Twilio texted to `phone`? A wrong, expired or already-used
 * code answers false (Twilio says 404 once a verification is used up or
 * expired). Anything else unexpected is logged and also answers false, so a
 * Twilio hiccup can never sign someone in.
 */
export async function checkPhoneVerification(
  config: TwilioVerifyConfig,
  phone: string,
  code: string,
  fetcher: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const res = await request(config, "VerificationCheck", { To: phone, Code: code }, fetcher);
    if (res.status === 404) return false;
    if (!res.ok) {
      console.error("Twilio Verify check failed:", res.status, await res.text().catch(() => ""));
      return false;
    }
    const body = (await res.json().catch(() => ({}))) as { status?: string; valid?: boolean };
    return body.status === "approved" && body.valid !== false;
  } catch (e) {
    console.error("Twilio Verify check failed:", String((e as Error)?.message ?? e));
    return false;
  }
}
