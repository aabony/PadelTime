import { createAuthClient } from "better-auth/react";
import { emailOTPClient, phoneNumberClient } from "better-auth/client/plugins";

// Same-origin API — no baseURL needed; works on workers.dev and the custom
// domain without changes. Auth is passwordless: a 6-digit code by text or email.
export const authClient = createAuthClient({
  plugins: [emailOTPClient(), phoneNumberClient()],
});
