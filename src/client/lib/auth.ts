import { CODE_VIA_HEADER } from "../../shared/phone";
import type { CodeVia } from "../../shared/phone";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, phoneNumberClient } from "better-auth/client/plugins";

// Same-origin API — no baseURL needed; works on workers.dev and the custom
// domain without changes. Auth is passwordless: a 6-digit code by text or email.
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), phoneNumberClient()],
});

/** Ask for a sign-in code to this number, on WhatsApp or by text. */
export const sendPhoneCode = (phoneNumber: string, via: CodeVia) =>
  authClient.phoneNumber.sendOtp({ phoneNumber }, { headers: { [CODE_VIA_HEADER]: via } });
