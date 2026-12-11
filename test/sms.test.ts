import { describe, expect, it } from "vitest";
import { checkPhoneVerification, startPhoneVerification, twilioVerifyConfig } from "../src/worker/lib/sms";
import type { Env } from "../src/worker/env";

const config = { accountSid: "AC123", authToken: "secret", serviceSid: "VA456" };

function fakeFetch(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

describe("Twilio Verify sign-in codes", () => {
  it("is off until all three secrets are set", () => {
    expect(twilioVerifyConfig({} as Env)).toBeNull();
    expect(twilioVerifyConfig({ TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t" } as Env)).toBeNull();
    expect(
      twilioVerifyConfig({ TWILIO_ACCOUNT_SID: " AC1 ", TWILIO_AUTH_TOKEN: "t", TWILIO_VERIFY_SERVICE_SID: "VA1" } as Env),
    ).toEqual({ accountSid: "AC1", authToken: "t", serviceSid: "VA1" });
  });

  it("asks Twilio to text a code to the number", async () => {
    const { fetcher, calls } = fakeFetch(201, { status: "pending" });
    await startPhoneVerification(config, "+15125550123", fetcher);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://verify.twilio.com/v2/Services/VA456/Verifications");
    expect(calls[0].init.method).toBe("POST");
    const form = new URLSearchParams(String(calls[0].init.body));
    expect(form.get("To")).toBe("+15125550123");
    expect(form.get("Channel")).toBe("sms");
    const auth = new Headers(calls[0].init.headers).get("authorization");
    expect(auth).toBe(`Basic ${btoa("AC123:secret")}`);
  });

  it("fails loudly when Twilio won't send", async () => {
    const { fetcher } = fakeFetch(400, { message: "Invalid parameter To" });
    await expect(startPhoneVerification(config, "+1", fetcher)).rejects.toThrow();
  });

  it("accepts a code only when Twilio approves it", async () => {
    const approved = fakeFetch(200, { status: "approved", valid: true });
    expect(await checkPhoneVerification(config, "+15125550123", "123456", approved.fetcher)).toBe(true);
    expect(approved.calls[0].url).toBe("https://verify.twilio.com/v2/Services/VA456/VerificationCheck");
    const form = new URLSearchParams(String(approved.calls[0].init.body));
    expect(form.get("To")).toBe("+15125550123");
    expect(form.get("Code")).toBe("123456");

    expect(await checkPhoneVerification(config, "+15125550123", "000000", fakeFetch(200, { status: "pending", valid: false }).fetcher)).toBe(false);
    // Expired or already used.
    expect(await checkPhoneVerification(config, "+15125550123", "123456", fakeFetch(404, {}).fetcher)).toBe(false);
    expect(await checkPhoneVerification(config, "+15125550123", "123456", fakeFetch(500, {}).fetcher)).toBe(false);
    const broken = (async () => {
      throw new Error("network down");
    }) as unknown as typeof fetch;
    expect(await checkPhoneVerification(config, "+15125550123", "123456", broken)).toBe(false);
  });
});
