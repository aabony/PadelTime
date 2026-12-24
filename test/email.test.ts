import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendOtpEmail } from "../src/worker/lib/email";
import type { Env } from "../src/worker/env";

const env = { RESEND_API_KEY: "re_test", MAIL_FROM: "BH Padel <login@example.com>" } as Env;
const reply = (status: number, headers: Record<string, string> = {}) => new Response(status === 200 ? "{}" : "nope", { status, headers });

describe("sendOtpEmail", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  const run = async (fetcher: typeof fetch) => {
    const done = sendOtpEmail(env, "a@b.co", "123456", fetcher).then(
      () => "sent",
      (e: Error) => e.message,
    );
    await vi.runAllTimersAsync();
    return done;
  };

  it("sends once when the provider answers", async () => {
    const fetcher = vi.fn(async () => reply(200));
    expect(await run(fetcher as unknown as typeof fetch)).toBe("sent");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("retries a rate limit (everyone signing in at once) and then delivers", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(reply(429, { "retry-after": "1" })).mockResolvedValueOnce(reply(429)).mockResolvedValueOnce(reply(200));
    expect(await run(fetcher as unknown as typeof fetch)).toBe("sent");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("retries a network failure or timeout", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("The operation timed out")).mockResolvedValueOnce(reply(200));
    expect(await run(fetcher as unknown as typeof fetch)).toBe("sent");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("doesn't retry a request the provider rejects outright (bad address)", async () => {
    const fetcher = vi.fn(async () => reply(422));
    expect(await run(fetcher as unknown as typeof fetch)).toBe("Could not send the sign-in code email");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("gives up after three attempts", async () => {
    const fetcher = vi.fn(async () => reply(503));
    expect(await run(fetcher as unknown as typeof fetch)).toBe("Could not send the sign-in code email");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("every attempt carries a timeout", async () => {
    const fetcher = vi.fn(async (_url: unknown, init?: RequestInit) => {
      expect(init?.signal).toBeInstanceOf(AbortSignal);
      return reply(200);
    });
    expect(await run(fetcher as unknown as typeof fetch)).toBe("sent");
  });

  describe("with Nightmail and Resend both set up", () => {
    const both = { ...env, NIGHTMAIL_API_KEY: "nm_test", MAIL_FROM: "BH Padel <login@new.example>", RESEND_MAIL_FROM: "BH Padel <login@old.example>" } as Env;
    const calls = (f: ReturnType<typeof vi.fn>) =>
      f.mock.calls.map(([url, init]) => ({ url: String(url), from: JSON.parse(init.body).from as string, headers: init.headers as Record<string, string> }));
    const send = async (fetcher: ReturnType<typeof vi.fn>, using: Env = both) => {
      const done = sendOtpEmail(using, "a@b.co", "123456", fetcher as unknown as typeof fetch).then(
        () => "sent",
        (e: Error) => e.message,
      );
      await vi.runAllTimersAsync();
      return done;
    };

    it("uses Nightmail alone when it accepts the email", async () => {
      const fetcher = vi.fn(async () => new Response("{}", { status: 202 }));
      expect(await send(fetcher)).toBe("sent");
      expect(calls(fetcher)).toMatchObject([{ url: "https://nightmail.dev/v1/emails/send", from: "BH Padel <login@new.example>" }]);
    });

    it("falls back to Resend, from its own domain, when Nightmail refuses (out of credit)", async () => {
      const fetcher = vi.fn().mockResolvedValueOnce(reply(402)).mockResolvedValueOnce(reply(200));
      expect(await send(fetcher)).toBe("sent");
      expect(calls(fetcher)[1]).toMatchObject({ url: "https://api.resend.com/emails", from: "BH Padel <login@old.example>" });
    });

    it("retries Nightmail with the same idempotency key, so nobody gets the code twice", async () => {
      const fetcher = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce(new Response("{}", { status: 202 }));
      expect(await send(fetcher)).toBe("sent");
      const [first, second] = calls(fetcher);
      expect(first.headers["Idempotency-Key"]).toBeTruthy();
      expect(second.headers["Idempotency-Key"]).toBe(first.headers["Idempotency-Key"]);
    });

    it("tries Resend first when EMAIL_FIRST says so, with Nightmail as the backup", async () => {
      const fetcher = vi.fn().mockResolvedValueOnce(reply(422)).mockResolvedValueOnce(new Response("{}", { status: 202 }));
      expect(await send(fetcher, { ...both, EMAIL_FIRST: "resend" })).toBe("sent");
      expect(calls(fetcher)).toMatchObject([
        { url: "https://api.resend.com/emails", from: "BH Padel <login@old.example>" },
        { url: "https://nightmail.dev/v1/emails/send", from: "BH Padel <login@new.example>" },
      ]);
    });

    it("fails only when both services do", async () => {
      expect(await send(vi.fn(async () => reply(422)))).toBe("Could not send the sign-in code email");
    });
  });
});
