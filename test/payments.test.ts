import { describe, expect, it } from "vitest";
import {
  STANDARD_PRICES,
  normalizePrices,
  paymentNote,
  parseDollars,
  parsePayMethod,
  paymentView,
  priceFor,
  validatePayout,
  venmoLink,
  zelleLink,
} from "../src/shared/payments";

const night = { priceCents: 2500, priceWomenCents: 2000 };

describe("prices", () => {
  it("reads dollars as typed and refuses anything else", () => {
    expect(["25", "$25", " 12.5 ", "12.05", "0"].map(parseDollars)).toEqual([2500, 2500, 1250, 1205, 0]);
    expect(["", "abc", "-5", "1.234", "1,000", "9999"].map(parseDollars)).toEqual([null, null, null, null, null, null]);
  });

  it("drops the other prices when there's no base price", () => {
    expect(normalizePrices({ priceCents: 0, priceWomenCents: 2000 })).toEqual({ priceCents: null, priceWomenCents: null });
    expect(normalizePrices({ priceCents: 2500, priceWomenCents: "20" })).toEqual({ priceCents: 2500, priceWomenCents: null });
  });

  it("charges women the women's price and everyone else the base price", () => {
    expect(priceFor(night, "man")).toBe(2500);
    expect(priceFor(night, "woman")).toBe(2000);
    expect(priceFor(night, null)).toBe(2500);
    expect(priceFor({ ...night, priceWomenCents: null }, "woman")).toBe(2500);
    expect(priceFor({ priceCents: null, priceWomenCents: null }, "woman")).toBeNull();
  });

  it("is $36 for men and $8 for women on a new night", () => {
    expect([priceFor(STANDARD_PRICES, "man"), priceFor(STANDARD_PRICES, "woman")]).toEqual([3600, 800]);
  });
});

describe("paymentView", () => {
  it("follows the night's price until it's paid, then stays put", () => {
    expect(paymentView({ status: "unpaid", customCents: null, paidCents: null }, 2500)).toEqual({ status: "unpaid", amountCents: 2500 });
    expect(paymentView({ status: "sent", customCents: null, paidCents: 2500 }, 3000)).toEqual({ status: "sent", amountCents: 2500 });
  });
  it("uses the player's own price, and zero plays free", () => {
    expect(paymentView({ status: "unpaid", customCents: 1500, paidCents: null }, 2500)).toEqual({ status: "unpaid", amountCents: 1500 });
    expect(paymentView({ status: "unpaid", customCents: 0, paidCents: null }, 2500)).toEqual({ status: "free", amountCents: 0 });
  });
});

describe("paymentNote", () => {
  const NY = "America/New_York";
  it("is the first name with the last initial, the night's date where it's played, and BH PADEL", () => {
    expect(paymentNote("Andrew Abony", Date.UTC(2027, 2, 28, 23), NY)).toBe("AndrewA 0328 BH PADEL");
    // 11:11 PM in Miami is already the next day in UTC.
    expect(paymentNote("Mary Jo smith", Date.UTC(2027, 0, 1, 4, 11), NY)).toBe("MaryS 1231 BH PADEL");
  });
  it("copes with a single name and a night without a date", () => {
    expect(paymentNote("Ann", null, NY)).toBe("Ann BH PADEL");
  });
});

describe("payment links", () => {
  it("fills in the amount, and the note for Venmo", () => {
    expect(venmoLink("some-name", 2500, "BH Padel 0328")).toBe("https://venmo.com/some-name?txn=pay&audience=private&amount=25&note=BH%20Padel%200328");
  });
});

describe("zelleLink", () => {
  const payout = { venmo: null, zelleEmail: "sam@example.com", zellePhone: "+15125550100", zelleName: "Sam Test" };
  const inside = (link: string | null) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(new URL(link!).searchParams.get("data")!), (c) => c.charCodeAt(0))));
  it("holds what a bank's own Zelle code holds", () => {
    expect(zelleLink(payout)).toMatch(/^https:\/\/enroll\.zellepay\.com\/qr-codes\?data=/);
    expect(inside(zelleLink(payout))).toEqual({ action: "payment", token: "5125550100", name: "Sam Test" });
  });
  it("uses the email without a US number, and survives accents", () => {
    expect(inside(zelleLink({ ...payout, zellePhone: null, zelleName: "José Peña ÿ" }))).toEqual({ action: "payment", token: "sam@example.com", name: "José Peña ÿ" });
    expect(inside(zelleLink({ ...payout, zellePhone: "+34600000000" })).token).toBe("sam@example.com");
    expect(zelleLink({ ...payout, zelleEmail: null, zellePhone: null })).toBeNull();
  });
});

describe("validatePayout", () => {
  it("accepts names and pasted links", () => {
    expect(validatePayout({ venmo: "https://venmo.com/u/some-name", zelleEmail: "sam@example.com", zellePhone: "(512) 555-0100", zelleName: " Sam Test " })).toEqual({
      ok: true,
      payout: { venmo: "some-name", zelleEmail: "sam@example.com", zellePhone: "+15125550100", zelleName: "Sam Test" },
    });
    expect(validatePayout({})).toEqual({ ok: true, payout: { venmo: null, zelleEmail: null, zellePhone: null, zelleName: null } });
  });
  it("refuses what the links couldn't use", () => {
    for (const bad of [{ venmo: "a b" }, { zelleEmail: "someone@" }, { zelleEmail: "5125550100" }, { zellePhone: "12" }, { zellePhone: "+34600000000" }]) expect(validatePayout(bad).ok).toBe(false);
  });
});

describe("ways to pay", () => {
  it("are Venmo and Zelle only", () => {
    expect(["venmo", "zelle", "cashapp", null].map(parsePayMethod)).toEqual(["venmo", "zelle", null, null]);
  });
});
