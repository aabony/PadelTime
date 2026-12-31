import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { emailOTP, phoneNumber } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./db/schema";
import type { Env } from "./env";
import { sendOtpEmail } from "./lib/email";
import { checkWhatsAppCode, sendWhatsAppCode } from "./lib/whatsappCode";
import { whatsappConfigured } from "./lib/whatsapp";
import { CODE_VIA_HEADER } from "../shared/phone";
import { checkPhoneVerification, startPhoneVerification, twilioVerifyConfig } from "./lib/sms";
import { canTextSignInCode, phoneAccountEmail } from "../shared/phone";

// Passwordless auth: a 6-digit one-time code, texted to a phone (the main way
// in) or emailed (the backup). Phone codes come from Twilio Verify, which
// makes and checks the code itself, or from our own WhatsApp number
// (lib/whatsappCode.ts) when the player asks for that; without Twilio secrets (local dev) Better
// Auth's own code is used and logged. A phone signs in to the account whose
// profile already has that number, so existing players keep their history.
// First-time phones and emails auto-create an account; the client then collects the
// player profile (name, phone, DOB, gender, level — src/shared/profile.ts) via
// PUT /api/me/profile. OTPs live in the existing `verification` table.
// Who is an admin (may run tournaments) comes from ADMIN_EMAILS, see
// routes/index.ts.
//
// Instantiated per request: env bindings are request-scoped on Workers, and
// baseURL follows the request origin so workers.dev and the custom domain
// both work with zero config changes.
//
// `waitUntil` (the request's ExecutionContext) lets the sign-in code email go
// out after the response: "Email me a code" answers as soon as the code is
// stored instead of waiting on the mail provider, and the send survives the
// client disconnecting.
export function makeAuth(env: Env, origin: string, waitUntil?: (p: Promise<unknown>) => void) {
  const db = drizzle(env.DB, { schema });
  const twilio = twilioVerifyConfig(env);
  const whatsapp = whatsappConfigured(env);
  return betterAuth({
    baseURL: origin,
    advanced: {
      ...(waitUntil ? { backgroundTasks: { handler: waitUntil } } : {}),
      // Rate limits count per visitor: Cloudflare puts the real address in this header.
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
    secret: env.BETTER_AUTH_SECRET || "insecure-dev-secret-change-me",
    database: drizzleAdapter(db, {
      provider: "sqlite",
      schema: {
        user: schema.user,
        session: schema.session,
        account: schema.account,
        verification: schema.verification,
      },
    }),
    plugins: [
      phoneNumber({
        otpLength: 6,
        expiresIn: 600, // 10 minutes, like Twilio Verify's own codes
        allowedAttempts: 5,
        // The number already on the profile ("+15129923681") is the sign-in identity.
        schema: { user: { fields: { phoneNumber: "phone", phoneNumberVerified: "phoneVerified" } } },
        phoneNumberValidator: (phone) => canTextSignInCode(phone),
        // Not async on purpose: Better Auth runs a returned promise in the
        // background, where a failure never reaches the player. A missing
        // Twilio setup throws right here, so the sign-in screen says so
        // instead of waiting for a text that will never come.
        sendOTP({ phoneNumber: phone, code }, ctx) {
          if (twilio && whatsapp && ctx?.request?.headers.get(CODE_VIA_HEADER) === "whatsapp") {
            // If WhatsApp can't take it, the player still gets a code: by text.
            return sendWhatsAppCode(env, db, phone, code)
              .catch((e) => (console.error("WhatsApp sign-in code failed:", e), false))
              .then((sent) => (sent ? undefined : startPhoneVerification(twilio, phone)));
          }
          if (twilio) return startPhoneVerification(twilio, phone);
          if (env.DEV_MODE !== "1") {
            console.error("Phone sign-in: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN or TWILIO_VERIFY_SERVICE_SID is missing");
            throw new APIError("SERVICE_UNAVAILABLE", {
              message: "Text codes aren't working right now. Sign in with your email instead.",
            });
          }
          console.log(`[dev] sign-in code for ${phone}: ${code}`);
        },
        // With Twilio, Twilio's code is the real one; Better Auth's (never sent) is ignored.
        // They may have asked for both, so a code from either place is good.
        verifyOTP: twilio
          ? async ({ phoneNumber: phone, code }) => (await checkWhatsAppCode(db, phone, code)) || checkPhoneVerification(twilio, phone, code)
          : undefined,
        signUpOnVerification: {
          getTempEmail: (phone) => phoneAccountEmail(phone),
          // The profile form asks for the real name before anything else.
          getTempName: () => "",
        },
      }),
      emailOTP({
        otpLength: 6,
        expiresIn: 600, // 10 minutes
        allowedAttempts: 5,
        // A phone account adds a real email from its profile. The code goes to the
        // new address and is required: whoever owns an email can sign in with it,
        // and ADMIN_EMAILS makes some of them admins.
        changeEmail: { enabled: true },
        async sendVerificationOTP({ email, otp, type }) {
          await sendOtpEmail(env, email, otp, type === "sign-in" ? "sign-in" : "confirm-email");
        },
      }),
    ],
    // Texts cost money, so asking for phone codes is limited per visitor when
    // Better Auth's rate limiting is on. Loose enough for a group registering
    // at once on the venue's wifi (one address); Twilio Verify also caps codes
    // per number and screens fraud, and only listed countries can get one.
    rateLimit: {
      customRules: {
        "/phone-number/send-otp": { window: 60, max: 10 },
        "/phone-number/verify": { window: 60, max: 20 },
      },
    },
    session: {
      // Phone-first, played weekly: regulars should rarely see the code screen.
      expiresIn: 60 * 60 * 24 * 90, // 90 days
      updateAge: 60 * 60 * 24, // extend once a day while active
      cookieCache: { enabled: true, maxAge: 300 },
    },
  });
}

export type Auth = ReturnType<typeof makeAuth>;
