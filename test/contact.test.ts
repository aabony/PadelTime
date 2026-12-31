import { describe, expect, it } from "vitest";
import { needsCountry, readContact } from "../src/shared/contact";
import { visitorNetwork } from "../src/worker/lib/signInCheck";

const phone = (value: string) => ({ contact: { via: "phone", value } });

describe("one box for a phone number or an email", () => {
  it("reads a US number however it's typed", () => {
    for (const t of ["3055550123", "(305) 555-0123", "305.555.0123", "1 305 555 0123", "+1 305 555 0123"]) expect(readContact(t, "1")).toEqual(phone("+13055550123"));
  });
  it("uses the picked country, unless the number brings its own", () => {
    expect(readContact("600 123 456", "34")).toEqual(phone("+34600123456"));
    expect(readContact("+34 600 123 456", "1")).toEqual(phone("+34600123456"));
  });
  it("reads an email, also one that starts with digits", () => {
    expect(readContact(" Dana@Example.com ", "1")).toEqual({ contact: { via: "email", value: "dana@example.com" } });
    expect(readContact("305dana@example.com", "1")).toEqual({ contact: { via: "email", value: "305dana@example.com" } });
  });
  it("says what's wrong with the kind of thing they typed", () => {
    for (const [t, why] of [["", /phone number or email/], ["dana@", /email/], ["dana", /email/], ["305555", /10 digits/], ["+99 1234567890", /country/]] as const) {
      expect(readContact(t, "1")).toEqual({ problem: expect.stringMatching(why) });
    }
  });
  it("asks for a country only while it's a number without its own", () => {
    expect(["3", "(305", "305d", "+34", "", "dana"].map(needsCountry)).toEqual([true, true, false, false, false, false]);
  });
});

describe("who counts as one visitor", () => {
  it("an IPv4 address, or a whole IPv6 network", () => {
    expect(visitorNetwork("203.0.113.9")).toBe("203.0.113.9");
    expect(visitorNetwork("2001:0db8:1:2:aaaa:bbbb:cccc:dddd")).toBe("2001:db8:1:2");
    expect(visitorNetwork("2001:db8:1:2::9")).toBe("2001:db8:1:2");
    expect(visitorNetwork("2001:db8::9")).toBe("2001:db8:0:0");
  });
});
