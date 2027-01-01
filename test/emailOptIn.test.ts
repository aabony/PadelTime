import { describe, expect, it } from "vitest";
import { emailConfirmed, optInEmail, optInToken, optInTokenValid } from "../src/worker/lib/emailOptIn";
import type { Env } from "../src/worker/env";

const env = { BETTER_AUTH_SECRET: "a" } as Env;
const DAY = 86_400_000;

describe("the confirmation link", () => {
  it("works for a week, for that account and address only", async () => {
    const t = await optInToken(env, "u1", "Ana@example.com", 1000);
    expect(await optInTokenValid(env, t, "ana@example.com", 1000 + 6 * DAY)).toBe(true);
    expect(await optInTokenValid(env, t, "ana@example.com", 1001 + 7 * DAY)).toBe(false);
    expect(await optInTokenValid(env, t, "other@example.com", 1000)).toBe(false);
    expect(await optInTokenValid(env, t.replace("u1", "u2"), "ana@example.com", 1000)).toBe(false);
    expect(await optInTokenValid({ BETTER_AUTH_SECRET: "b" } as Env, t, "ana@example.com", 1000)).toBe(false);
  });
  it("junk is refused", async () => {
    for (const t of ["", "u1", "u1.99999999999999.zz", "..", "a.b.c.d"]) expect(await optInTokenValid(env, t, "ana@example.com", 0)).toBe(false);
  });
  it("a new address has to be confirmed again", () => {
    expect(emailConfirmed({ email: "Ana@example.com", gameEmailFor: "ana@example.com" })).toBe(true);
    expect(emailConfirmed({ email: "new@example.com", gameEmailFor: "ana@example.com" })).toBe(false);
    expect(emailConfirmed({ email: "ana@example.com", gameEmailFor: null })).toBe(false);
  });
});

it("the email has the link in both versions, and names are escaped", () => {
  const m = optInEmail("<Ana>", "https://bhpadel.app/confirm-email?t=x", "https://bhpadel.app");
  expect(m.text).toContain("https://bhpadel.app/confirm-email?t=x");
  expect(m.html).toContain('href="https://bhpadel.app/confirm-email?t=x"');
  expect(m.html).not.toContain("<Ana>");
});
