import { useEffect, useState } from "react";
import type { Contact } from "../../shared/activate";
import { canTextSignInCode, formatPhone, normalizePhone, realEmail } from "../../shared/phone";
import type { UserInfo } from "../../shared/types";
import { withTimeout } from "../lib/api";
import { authClient, sendPhoneCode } from "../lib/auth";
import type { CodeVia } from "../../shared/phone";
import { SMS_INSTEAD, SendCodeButtons, sentWhere } from "./CodeChoice";
import { BigInput } from "./bigForm";
import { PhoneField } from "./PhoneField";
import { Button, ErrorNote } from "./ui";

type Result = { error: { message?: string } | null };

const COPY = {
  phone: {
    title: "Confirm your mobile number",
    change: "Change number",
    help: "No code? Check the number. If it's on another BH Padel account, sign in with it instead.",
  },
  email: {
    title: "Confirm your email",
    change: "Change email",
    help: "No email? Check your spam. If it's on another BH Padel account, sign in with it instead.",
  },
};

const link = "py-2 font-bold text-royal hover:text-royal-dark disabled:font-medium disabled:text-muted";

/**
 * The way in they didn't use: a code to their email for someone who signs in by text, and
 * the other way round. It only counts once the code is typed in, because either one opens
 * the account. It can be put off, but only after trying: a code that never comes must not
 * keep anyone from playing.
 */
export function ContactStep({ user, contact, onDone, onLater }: { user: UserInfo; contact: Contact; onDone: () => void; onLater: () => void }) {
  const byPhone = contact === "phone";
  const onFile = byPhone ? normalizePhone(user.phone ?? "") : realEmail(user.email).toLowerCase();
  const [codeVia, setCodeVia] = useState<CodeVia>("whatsapp");
  const [entry, setEntry] = useState(onFile);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = COPY[contact];

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const attempt = async (work: () => Promise<Result>, fallback: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const res = await withTimeout(work());
      const why = res.error?.message;
      if (res.error) setError(!why || /^invalid otp$/i.test(why) ? fallback : /already (exists|in use)/i.test(why) ? `That ${byPhone ? "number" : "email"} is already on another BH Padel account.` : why);
      return !res.error;
    } catch {
      setError(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const send = async (by: CodeVia = codeVia) => {
    const to = byPhone ? normalizePhone(entry) : entry.trim().toLowerCase();
    if (byPhone && !canTextSignInCode(to)) return setError("Enter your mobile number, area code first.");
    if (!byPhone && !/^\S+@\S+\.\S+$/.test(to)) return setError("Enter your email.");
    setTried(true);
    setCodeVia(by);
    const sent = await attempt(
      () =>
        byPhone
          ? sendPhoneCode(to, by)
          : to === onFile
            ? authClient.emailOtp.sendVerificationOtp({ email: to, type: "email-verification" })
            : authClient.emailOtp.requestEmailChange({ newEmail: to }),
      "Couldn't send the code. Try again.",
    );
    if (!sent) return;
    setSentTo(to);
    setCode("");
    setWait(30);
  };
  const confirm = async (otp: string) => {
    if (!sentTo || busy) return;
    const ok = await attempt(
      () =>
        byPhone
          ? // The number on file is only marked confirmed; a different one replaces it. Neither signs in anew.
            authClient.phoneNumber.verify({ phoneNumber: sentTo, code: otp, ...(sentTo === onFile ? { disableSession: true } : { updatePhoneNumber: true }) })
          : sentTo === onFile
            ? authClient.emailOtp.verifyEmail({ email: sentTo, otp })
            : authClient.emailOtp.changeEmail({ newEmail: sentTo, otp }),
      "That code isn't right. Check it and try again.",
    );
    if (ok) onDone();
    else setCode("");
  };

  return (
    <form
      noValidate
      data-testid="activate-contact"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy) return;
        if (!sentTo) void send("whatsapp");
        else if (code.length === 6) void confirm(code);
      }}
    >
      <h4 className="text-2xl font-black tracking-tight text-navy">{sentTo ? "Enter the code" : copy.title}</h4>
      <p className="mt-1 break-words text-[15px] text-help">
        {sentTo ? (
          <>
            {sentWhere(byPhone ? codeVia : null)} <b className="text-navy">{byPhone ? formatPhone(sentTo) : sentTo}</b>.
          </>
        ) : (
          "It's your second way to sign in, so you never lose your points."
        )}
      </p>
      <div className="mt-5 space-y-4">
        {sentTo ? (
          <BigInput
            aria-label="6-digit code"
            className="text-center text-2xl! font-extrabold tracking-[0.35em]"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void confirm(digits);
            }}
          />
        ) : byPhone ? (
          <PhoneField big value={entry} onChange={setEntry} autoComplete="tel" />
        ) : (
          <BigInput
            aria-label="Email"
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            placeholder="you@example.com"
            value={entry}
            onChange={(e) => setEntry(e.target.value)}
          />
        )}
        <ErrorNote message={error} />
        {byPhone && !sentTo ? (
          <SendCodeButtons busy={busy} onText={() => void send("sms")} />
        ) : (
          <Button className="w-full" size="lg" type="submit" busy={busy} disabled={!!sentTo && code.length !== 6}>
            {sentTo ? "Continue" : "Email me a code"}
          </Button>
        )}
        {sentTo && (
          <>
            <div className="flex justify-between">
              <button type="button" className={link} onClick={() => (setSentTo(null), setError(null))}>
                {copy.change}
              </button>
              <button type="button" className={link} disabled={busy || wait > 0} onClick={() => void send()}>
                {wait > 0 ? `Resend in ${wait}s` : "Resend code"}
              </button>
            </div>
            {byPhone && codeVia === "whatsapp" && (
              <button type="button" className={`${link} block w-full text-center`} disabled={busy} onClick={() => void send("sms")}>
                {SMS_INSTEAD}
              </button>
            )}
            <p className="text-sm text-help">{copy.help}</p>
          </>
        )}
        {tried && (
          <button type="button" className={`${link} block w-full text-center`} disabled={busy} onClick={onLater}>
            Do this later
          </button>
        )}
      </div>
    </form>
  );
}
