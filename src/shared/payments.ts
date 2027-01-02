// Paying for a night: prices, the payment note, and the links that open Venmo and Zelle.
//
// Money never touches the app. Players pay the organizer directly, then mark
// their payment sent; the organizer confirms it once the money has arrived.
// Amounts are whole cents everywhere.

import { normalizePhone, isValidPhone } from "./phone";

/** What a night costs, for men and for women. A null base price is a free night. */
export interface NightPrices {
  priceCents: number | null;
  /** Null falls back to the base price. */
  priceWomenCents: number | null;
}

export const NO_PRICES: NightPrices = { priceCents: null, priceWomenCents: null };

/** What a new night costs unless the organizer says otherwise. */
export const STANDARD_PRICES: NightPrices = { priceCents: 3600, priceWomenCents: 800 };

export type PayMethod = "venmo" | "zelle";
export const PAY_METHODS: PayMethod[] = ["venmo", "zelle"];
export const PAY_METHOD_LABEL: Record<PayMethod, string> = { venmo: "Venmo", zelle: "Zelle" };
export const parsePayMethod = (v: unknown): PayMethod | null => (PAY_METHODS.includes(v as PayMethod) ? (v as PayMethod) : null);

/** As stored. "refunded" is only for someone who paid and then left. */
export type StoredPaymentStatus = "unpaid" | "sent" | "confirmed" | "refunded";
/** As shown: someone with nothing to pay is "free". */
export type PaymentStatus = StoredPaymentStatus | "free";

/** Where players send the money. Set once per organizer, used for every night they create. */
export interface PayoutDetails {
  /** Without the @. */
  venmo: string | null;
  /** Zelle finds a person by email, phone, or either: whichever they enrolled with their bank. */
  zelleEmail: string | null;
  /** In international form. */
  zellePhone: string | null;
  zelleName: string | null;
}

export const NO_PAYOUT: PayoutDetails = { venmo: null, zelleEmail: null, zellePhone: null, zelleName: null };
export const hasPayout = (p: PayoutDetails): boolean => !!(p.venmo || p.zelleEmail || p.zellePhone);

/** A player's own payment for a night. */
export interface MyPayment {
  status: PaymentStatus;
  amountCents: number;
  /** What to write in the payment's memo. */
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
  /** The memo their payment comes with. */
  note: string;
  method: PayMethod | null;
  /** Off the roster (or back on the waitlist) with money sent. */
  left: boolean;
}

/** What GET /sessions/:id/payments returns to the organizer. */
export interface PaymentsSummary {
  payments: PaymentRow[];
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
  /** Unpaid players who switched payment messages off. */
  off: string[];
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
  return { priceCents, priceWomenCents: normalizeCents(body.priceWomenCents) };
}

export const pricesVary = (p: NightPrices): boolean => p.priceWomenCents != null && p.priceWomenCents !== p.priceCents;

/** The night's price for this player. Without a gender on file it's the base price. Null on a free night. */
export function priceFor(prices: NightPrices, gender: string | null): number | null {
  if (prices.priceCents == null) return null;
  return gender === "woman" && prices.priceWomenCents != null ? prices.priceWomenCents : prices.priceCents;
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

/**
 * The memo on a payment: "AndrewA 0328 BH PADEL" for Andrew Abony on a March 28 night, by the calendar where the
 * games are. The name says who paid, the date for which night.
 */
export function paymentNote(name: string, startsAt: number | null, timeZone: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const who = (words[0] ?? "") + (words.length > 1 ? [...words[words.length - 1]][0].toUpperCase() : "");
  let date = "";
  if (startsAt != null) {
    const parts = new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", timeZone }).formatToParts(startsAt);
    const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    date = part("month") + part("day");
  }
  return [who, date, "BH PADEL"].filter(Boolean).join(" ");
}

/** One player's own code for the night. Stored, not shown: the memo carries their name instead. */
export const paymentCode = (random: string): string => `BH-${random}`;

const enc = encodeURIComponent;

/** Opens Venmo on the organizer's account with the amount and note filled in. The note is private to the two of them. */
export function venmoLink(username: string, cents: number, note: string): string {
  return `https://venmo.com/${enc(username)}?txn=pay&audience=private&amount=${dollars(cents)}&note=${enc(note)}`;
}

/**
 * What a Zelle QR code holds, which is a link: it opens Zelle's "Find your bank" page, and from there the player's own
 * bank app with the organizer filled in. It can't carry an amount or a memo. Zelle uses US numbers without the +1.
 */
export function zelleLink(p: PayoutDetails): string | null {
  const token = p.zellePhone?.startsWith("+1") ? p.zellePhone.slice(2) : p.zelleEmail;
  if (!token) return null;
  const json = JSON.stringify({ action: "payment", token, name: p.zelleName ?? "" });
  const data = btoa(String.fromCharCode(...new TextEncoder().encode(json)));
  return `https://enroll.zellepay.com/qr-codes?data=${enc(data)}`;
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** Payout details as typed ("@name", a pasted profile link) into what the link and the bank need. Blank fields are allowed. */
export function validatePayout(body: Record<string, unknown>): { ok: true; payout: PayoutDetails } | { ok: false; error: string } {
  const venmo = text(body.venmo).replace(/^(https?:\/\/)?(www\.|account\.)?venmo\.com\/(u\/)?/i, "").replace(/^@/, "").replace(/[/?].*$/, "");
  if (venmo && !/^[A-Za-z0-9_-]{5,30}$/.test(venmo)) return { ok: false, error: "That Venmo username doesn't look right. It's the name after the @ on your Venmo profile." };
  const zelleEmail = text(body.zelleEmail);
  if (zelleEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(zelleEmail) || zelleEmail.length > 120)) return { ok: false, error: "That Zelle email doesn't look right." };
  const zellePhone = text(body.zellePhone) ? normalizePhone(text(body.zellePhone)) : "";
  if (text(body.zellePhone) && !isValidPhone(zellePhone)) return { ok: false, error: "That Zelle phone number doesn't look right." };
  if (zellePhone && !zellePhone.startsWith("+1")) return { ok: false, error: "Zelle only works with US phone numbers." };
  return {
    ok: true,
    payout: {
      venmo: venmo || null,
      zelleEmail: zelleEmail || null,
      zellePhone: zellePhone || null,
      zelleName: zelleEmail || zellePhone ? text(body.zelleName).slice(0, 80) || null : null,
    },
  };
}
