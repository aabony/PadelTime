// Paying for a night: prices, the payment note, and the links that open Venmo and Cash App.
//
// Money never touches the app. Players pay the organizer directly, then mark
// their payment sent; the organizer confirms it once the money has arrived.
// Amounts are whole cents everywhere.

import { normalizePhone, isValidPhone } from "./phone";
import { isNewbie } from "./levels";

/** What a night costs. A null base price is a free night; the other two are optional and fall back to it. */
export interface NightPrices {
  priceCents: number | null;
  priceWomenCents: number | null;
  priceNewbieCents: number | null;
}

export const NO_PRICES: NightPrices = { priceCents: null, priceWomenCents: null, priceNewbieCents: null };

export type PayMethod = "venmo" | "cashapp" | "zelle";
export const PAY_METHODS: PayMethod[] = ["venmo", "cashapp", "zelle"];
export const PAY_METHOD_LABEL: Record<PayMethod, string> = { venmo: "Venmo", cashapp: "Cash App", zelle: "Zelle" };
export const parsePayMethod = (v: unknown): PayMethod | null => (PAY_METHODS.includes(v as PayMethod) ? (v as PayMethod) : null);

/** As stored. "refunded" is only for someone who paid and then left. */
export type StoredPaymentStatus = "unpaid" | "sent" | "confirmed" | "refunded";
/** As shown: someone with nothing to pay is "free". */
export type PaymentStatus = StoredPaymentStatus | "free";

/** Where players send the money. Set once per organizer, used for every night they create. */
export interface PayoutDetails {
  /** Without the @. */
  venmo: string | null;
  /** Without the $. */
  cashapp: string | null;
  /** Zelle finds a person by email, phone, or either: whichever they enrolled with their bank. */
  zelleEmail: string | null;
  /** In international form. */
  zellePhone: string | null;
  zelleName: string | null;
}

export const NO_PAYOUT: PayoutDetails = { venmo: null, cashapp: null, zelleEmail: null, zellePhone: null, zelleName: null };
export const hasPayout = (p: PayoutDetails): boolean => !!(p.venmo || p.cashapp || p.zelleEmail || p.zellePhone);

/** A player's own payment for a night. */
export interface MyPayment {
  status: PaymentStatus;
  amountCents: number;
  /** What to write in the payment's note, the same for everyone on the night. */
  note: string;
  method: PayMethod | null;
  organizerName: string;
  payout: PayoutDetails;
}

export interface PaymentRow {
  id: string;
  name: string;
  status: PaymentStatus;
  amountCents: number;
  /** The organizer set this player's price by hand. */
  custom: boolean;
  method: PayMethod | null;
  /** Off the roster (or back on the waitlist) with money sent. */
  left: boolean;
}

/** What GET /sessions/:id/payments returns to the organizer. */
export interface PaymentsSummary {
  payments: PaymentRow[];
  /** The note players put on their payment. */
  note: string;
  /** The night's organizer has filled in at least one way to be paid. */
  payoutReady: boolean;
  /** The payout details are this viewer's to fill in. */
  payoutMine: boolean;
  whatsapp: boolean;
  /** Unpaid players with a phone who haven't had a payment reminder. */
  toRemind: number;
  /** Unpaid players with a phone who have had one. */
  reminded: number;
  /** Unpaid players the app can't message. */
  noPhone: string[];
}

export const MAX_PRICE_CENTS = 100_000;

/** Cents from the API: a whole number from 0 to the maximum, else null. */
export function normalizeCents(v: unknown): number | null {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_PRICE_CENTS ? v : null;
}

/** A price as typed: "25", "$25", "12.50". Null when it isn't one. */
export function parseDollars(text: string): number | null {
  const m = text.trim().replace(/^\$\s*/, "").match(/^(\d{1,4})(?:\.(\d{1,2}))?$/);
  if (!m) return null;
  return normalizeCents(Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0")));
}

/** "25" or "12.50", as payment apps want it. */
export function dollars(cents: number): string {
  return cents % 100 === 0 ? String(cents / 100) : (cents / 100).toFixed(2);
}

export const money = (cents: number): string => `$${dollars(cents)}`;

/** Prices from a request body. With no base price (or a base of zero) the night is free. */
export function normalizePrices(body: Record<string, unknown>): NightPrices {
  const priceCents = normalizeCents(body.priceCents);
  if (!priceCents) return { ...NO_PRICES };
  return { priceCents, priceWomenCents: normalizeCents(body.priceWomenCents), priceNewbieCents: normalizeCents(body.priceNewbieCents) };
}

export const pricesVary = (p: NightPrices): boolean =>
  [p.priceWomenCents, p.priceNewbieCents].some((x) => x != null && x !== p.priceCents);

/** The night's price for this player: the newbie price first, then the women's, then everyone's. Null on a free night. */
export function priceFor(prices: NightPrices, player: { gender: string | null; level: number | null; newbie?: boolean }): number | null {
  if (prices.priceCents == null) return null;
  if (prices.priceNewbieCents != null && (player.newbie || isNewbie(player.level))) return prices.priceNewbieCents;
  if (prices.priceWomenCents != null && player.gender === "woman") return prices.priceWomenCents;
  return prices.priceCents;
}

/**
 * What a payment shows as. Once sent, the amount is fixed: changing the night's
 * price later doesn't rewrite what somebody already paid.
 */
export function paymentView(
  row: { status: StoredPaymentStatus; customCents: number | null; paidCents: number | null },
  nightPrice: number,
): { status: PaymentStatus; amountCents: number } {
  const due = row.customCents ?? nightPrice;
  if (row.status !== "unpaid") return { status: row.status, amountCents: row.paidCents ?? due };
  return { status: due === 0 ? "free" : "unpaid", amountCents: due };
}

/** The note on a payment: "BH Padel 0328" for a night on March 28, by the calendar where the games are. */
export function paymentNote(startsAt: number | null, timeZone: string): string {
  if (startsAt == null) return "BH Padel";
  const parts = new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", timeZone }).formatToParts(startsAt);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `BH Padel ${part("month")}${part("day")}`;
}

/** One player's own code for the night. Stored, not shown: the note is the night's, and payers are matched by name and amount. */
export const paymentCode = (random: string): string => `BH-${random}`;

const enc = encodeURIComponent;

/** Opens Venmo on the organizer's account with the amount and note filled in. The note is private to the two of them. */
export function venmoLink(username: string, cents: number, note: string): string {
  return `https://venmo.com/${enc(username)}?txn=pay&audience=private&amount=${dollars(cents)}&note=${enc(note)}`;
}

/** Opens Cash App with the amount filled in. Its links can't carry a note. */
export function cashAppLink(cashtag: string, cents: number): string {
  return `https://cash.app/$${enc(cashtag)}/${dollars(cents)}`;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Payout details as typed ("@name", "$tag", a pasted profile link) into what the links need. Blank fields are allowed. */
export function validatePayout(body: Record<string, unknown>): { ok: true; payout: PayoutDetails } | { ok: false; error: string } {
  const venmo = text(body.venmo).replace(/^(https?:\/\/)?(www\.|account\.)?venmo\.com\/(u\/)?/i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  if (venmo && !/^[A-Za-z0-9_-]{5,30}$/.test(venmo)) return { ok: false, error: "That Venmo username doesn't look right. It's the name after the @ on your Venmo profile." };
  const cashapp = text(body.cashapp).replace(/^(https?:\/\/)?(www\.)?cash\.app\//i, "").replace(/^\$/, "").replace(/[/?].*$/, "");
  if (cashapp && !/^(?=.*[A-Za-z])[A-Za-z0-9_-]{1,20}$/.test(cashapp)) return { ok: false, error: "That $cashtag doesn't look right. It's the name after the $ in Cash App." };
  const zelleEmail = text(body.zelleEmail);
  if (zelleEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(zelleEmail) || zelleEmail.length > 120)) return { ok: false, error: "That Zelle email doesn't look right." };
  const zellePhone = text(body.zellePhone) ? normalizePhone(text(body.zellePhone)) : "";
  if (text(body.zellePhone) && !isValidPhone(zellePhone)) return { ok: false, error: "That Zelle phone number doesn't look right." };
  return {
    ok: true,
    payout: {
      venmo: venmo || null,
      cashapp: cashapp || null,
      zelleEmail: zelleEmail || null,
      zellePhone: zellePhone || null,
      zelleName: zelleEmail || zellePhone ? text(body.zelleName).slice(0, 80) || null : null,
    },
  };
}
