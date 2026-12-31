import { US_DIGITS, DEFAULT_COUNTRY_CODE, canTextSignInCode, formatPhone, joinPhone, normalizePhone, phoneProblem } from "./phone";

// The sign-in screens' one box: a phone number or an email, told apart by what is typed.

export interface Contact {
  via: "phone" | "email";
  /** As stored: "+15125550123" or a lowercase email. */
  value: string;
}

/** Any letter or an @ makes it an email; phone numbers have neither. */
export const looksLikeEmail = (typed: string): boolean => /[@\p{L}]/u.test(typed);

/** Digits so far, without their own +code: this is when a country is needed. */
export const needsCountry = (typed: string): boolean => /\d/.test(typed) && !looksLikeEmail(typed) && !typed.trim().startsWith("+");

/** What was typed, ready to send a code to, or what to say when it can't be. `country` is a dial code ("1"). */
export function readContact(typed: string, country: string): { contact: Contact } | { problem: string } {
  const text = typed.trim();
  if (!text) return { problem: "Enter your phone number or email" };
  if (looksLikeEmail(text)) {
    const email = text.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { contact: { via: "email", value: email } } : { problem: "That email doesn't look right. Check it and try again." };
  }
  let phone = text.startsWith("+") ? normalizePhone(text) : joinPhone(country, text);
  // "1 512 555 0123": the 1 is already the country.
  const digits = text.replace(/\D/g, "");
  if (!text.startsWith("+") && country === DEFAULT_COUNTRY_CODE && digits.length === US_DIGITS + 1 && digits.startsWith("1")) phone = `+${digits}`;
  if (canTextSignInCode(phone)) return { contact: { via: "phone", value: phone } };
  return { problem: phoneProblem(phone) ?? "We can't text that country yet. Use your email instead." };
}

/** For reading: "+1 (512) 555-0123", or the email. */
export const showContact = (c: Contact): string => (c.via === "phone" ? formatPhone(c.value) : c.value);

/** Does an account have it? "unknown": not said, so the screens go straight to the code. */
export type AccountCheck = "found" | "new" | "unknown";
