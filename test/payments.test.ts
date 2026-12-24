import { describe, expect, it } from "vitest";
import {
  cashAppLink,
  normalizePrices,
  paymentNote,
  parseDollars,
  paymentView,
  priceFor,
  validatePayout,
  venmoLink,
} from "../src/shared/payments";

const night = { priceCents: 2500, priceWomenCents: 2000, priceNewbieCents: 1000 };

describe("prices", () => {
  it("reads dollars as typed and refuses anything else", () => {
    expect(["25", "$25", " 12.5 ", "12.05", "0"].map(parseDollars)).toEqual([2500, 2500, 1250, 1205, 0]);
    expect(["", "abc", "-5", "1.234", "1,000", "9999"].map(parseDollars)).toEqual([null, null, null, null, null, null]);
  });

  it("drops the other prices when there's no base price", () => {
    expect(normalizePrices({ priceCents: 0, priceWomenCents: 2000 })).toEqual({ priceCents: null, priceWomenCents: null, priceNewbieCents: null });
    expect(normalizePrices({ priceCents: 2500, priceWomenCents: "20" })).toEqual({ priceCents: 2500, priceWomenCents: null, priceNewbieCents: null });
  });

  it("charges the newbie price first, then the women's, then everyone's", () => {
    expect(priceFor(night, { gender: "man", level: 4 })).toBe(2500);
    expect(priceFor(night, { gender: "woman", level: 4 })).toBe(2000);
    expect(priceFor(night, { gender: "woman", level: 4, newbie: true })).toBe(1000);
    expect(priceFor({ ...night, priceNewbieCents: null }, { gender: "man", level: 4, newbie: true })).toBe(2500);
    expect(priceFor({ priceCents: null, priceWomenCents: null, priceNewbieCents: null }, { gender: "man", level: 4 })).toBeNull();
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
  it("is BH Padel and the night's month and day where it's played", () => {
    expect(paymentNote(Date.UTC(2027, 2, 28, 23), "America/New_York")).toBe("BH Padel 0328");
    // 11:11 PM in Miami is already the next day in UTC.
    expect(paymentNote(Date.UTC(2027, 0, 1, 4, 11), "America/New_York")).toBe("BH Padel 1231");
    expect(paymentNote(null, "America/New_York")).toBe("BH Padel");
  });
});

describe("payment links", () => {
  it("fills in the amount, and the note for Venmo", () => {
    expect(venmoLink("some-name", 2500, "BH Padel 0328")).toBe("https://venmo.com/some-name?txn=pay&audience=private&amount=25&note=BH%20Padel%200328");
    expect(cashAppLink("somename", 1250)).toBe("https://cash.app/$somename/12.50");
  });
});

describe("validatePayout", () => {
  it("accepts names, tags and pasted links", () => {
    expect(validatePayout({ venmo: "https://venmo.com/u/some-name", cashapp: "$somename", zelleEmail: "sam@example.com", zellePhone: "(512) 555-0100", zelleName: " Sam Test " })).toEqual({
      ok: true,
      payout: { venmo: "some-name", cashapp: "somename", zelleEmail: "sam@example.com", zellePhone: "+15125550100", zelleName: "Sam Test" },
    });
    expect(validatePayout({})).toEqual({ ok: true, payout: { venmo: null, cashapp: null, zelleEmail: null, zellePhone: null, zelleName: null } });
  });
  it("refuses what the links couldn't use", () => {
    for (const bad of [{ venmo: "a b" }, { cashapp: "$123" }, { zelleEmail: "someone@" }, { zelleEmail: "5125550100" }, { zellePhone: "12" }]) expect(validatePayout(bad).ok).toBe(false);
  });
});
