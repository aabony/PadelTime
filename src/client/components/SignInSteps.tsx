import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { readContact, showContact } from "../../shared/contact";
import type { AccountCheck, Contact } from "../../shared/contact";
import { DEFAULT_COUNTRY_CODE } from "../../shared/phone";
import { Api, ApiError, withTimeout } from "../lib/api";
import { authClient } from "../lib/auth";
import { ContactField } from "./ContactField";
import { Button, ErrorNote, cls } from "./ui";

type Result = { error: { message?: string } | null };

const link = "font-bold text-royal hover:text-royal-dark disabled:font-medium disabled:text-muted";

/**
 * Passwordless sign-in, wherever it appears: one box for a phone number or an email.
 * One we know goes straight to its code; a new one says "Create new account" first, so
 * nobody starts a second account by typing the wrong one of their two.
 */
export function SignInSteps({
  onSignedIn,
  compact = false,
  returning = false,
  eyebrow,
  foot,
}: {
  /** The code was right. The button keeps spinning until this page is left. */
  onSignedIn: (who: string) => void | Promise<void>;
  /** Inside a card: smaller headings, and the page doesn't open with the keyboard up. */
  compact?: boolean;
  /** For people who have played before: one we don't know is more likely their other number or email than a new person. */
  returning?: boolean;
  eyebrow?: ReactNode;
  foot?: ReactNode;
}) {
  const [step, setStep] = useState<"start" | "new" | "code">("start");
  const [typed, setTyped] = useState("");
  const [country, setCountry] = useState(DEFAULT_COUNTRY_CODE);
  const [contact, setContact] = useState<Contact | null>(null);
  const [account, setAccount] = useState<AccountCheck>("unknown");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const verifying = useRef(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Whatever happens to a request (a slow network, a dropped connection, a
  // thrown error) the button comes back with a message. It never just spins.
  const problem = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

  const sendCode = async (to: Contact) => {
    setBusy(true);
    setError(null);
    try {
      const res = await withTimeout<Result>(
        to.via === "phone"
          ? authClient.phoneNumber.sendOtp({ phoneNumber: to.value })
          : authClient.emailOtp.sendVerificationOtp({ email: to.value, type: "sign-in" }),
      );
      if (res.error) return setError(res.error.message ?? "Couldn't send the code. Try again.");
      setStep("code");
      setCode("");
      setCooldown(30);
    } catch (e) {
      setError(problem(e, "Couldn't send the code. Check your connection and try again."));
    } finally {
      setBusy(false);
    }
  };

  const start = async () => {
    const read = readContact(typed, country);
    if ("problem" in read) return setError(read.problem);
    setContact(read.contact);
    setBusy(true);
    setError(null);
    // Not knowing never stops anyone: they get their code, as either kind of player.
    const answer = await Api.checkAccount(read.contact.value)
      .then((r) => r.account)
      .catch((): AccountCheck => "unknown");
    setAccount(answer);
    if (answer === "new") {
      setBusy(false);
      setStep("new");
      return;
    }
    await sendCode(read.contact);
  };

  const verify = async (otp: string) => {
    if (verifying.current || !contact) return;
    verifying.current = true;
    setBusy(true);
    setError(null);
    const stop = (why: string) => {
      setBusy(false);
      verifying.current = false;
      setError(why);
    };
    let res: Result;
    try {
      res = await withTimeout<Result>(
        contact.via === "phone"
          ? authClient.phoneNumber.verify({ phoneNumber: contact.value, code: otp })
          : authClient.signIn.emailOtp({ email: contact.value, otp }),
      );
    } catch (e) {
      return stop(problem(e, "Couldn't check the code. Check your connection and try again."));
    }
    if (res.error) {
      setCode("");
      // "Invalid OTP" means nothing to a player; other messages (expired, too many tries) are kept.
      const why = res.error.message;
      return stop(!why || /^invalid otp$/i.test(why) ? "That code isn't right. Check it and try again." : why);
    }
    await onSignedIn(showContact(contact));
  };

  // Auto-verify the moment 6 digits are in.
  useEffect(() => {
    if (step === "code" && /^\d{6}$/.test(code)) void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step]);

  const back = () => {
    setStep("start");
    setError(null);
  };
  const Title = compact ? "h2" : "h1";
  const titleCls = compact ? "text-xl font-black text-navy" : "text-[27px] font-black leading-tight tracking-tight text-navy";
  const textCls = cls("break-words", compact ? "mt-1 text-help" : "mt-2 text-muted");
  const formCls = compact ? "mt-4 space-y-4" : "mt-6 space-y-5";
  const who = contact && <b className={cls("text-navy", contact.via === "phone" && "whitespace-nowrap")}>{showContact(contact)}</b>;
  const sends = contact?.via === "phone" ? "text" : "email";

  if (step === "new" && contact && returning) {
    return (
      <>
        <Title className={titleCls}>We can't find that one</Title>
        <p className={textCls}>
          There's no profile under {who}. Yours may be under {contact.via === "phone" ? "your email or another number" : "your phone number or another email"}.
        </p>
        <div className={formCls}>
          <ErrorNote message={error} />
          <Button className="w-full" size="lg" type="button" disabled={busy} onClick={back}>
            Try a different one
          </Button>
          <Button className="w-full" size="lg" type="button" variant="outline" busy={busy} onClick={() => void sendCode(contact)}>
            Create new account
          </Button>
        </div>
      </>
    );
  }

  if (step === "new" && contact) {
    return (
      <>
        <Title className={titleCls}>Create new account</Title>
        <p className={textCls}>
          {who} is new to BH Padel. We'll {sends} you a 6-digit code to get started.
        </p>
        <div className={formCls}>
          <ErrorNote message={error} />
          <Button className="w-full" size="lg" type="button" busy={busy} onClick={() => void sendCode(contact)}>
            Create new account
          </Button>
          <div className="text-center">
            <p className="text-sm text-help">Played with us before? Your account may be under your {contact.via === "phone" ? "email or another number" : "phone number or another email"}.</p>
            <button type="button" className={cls(link, "mt-1 w-full py-2")} disabled={busy} onClick={back}>
              Try a different one
            </button>
          </div>
        </div>
      </>
    );
  }

  if (step === "code" && contact) {
    return (
      <>
        <Title className={titleCls}>{account !== "found" ? "Enter the code" : returning ? "We found you" : "Welcome back"}</Title>
        <p className={textCls}>
          {account === "found" ? <>{!returning && "We found your account. "}Enter the code we sent to {who}{returning && " to activate your profile"}.</> : <>Sent to {who}.</>}
        </p>
        <form
          className={formCls}
          onSubmit={(e) => {
            e.preventDefault();
            if (/^\d{6}$/.test(code)) void verify(code);
          }}
        >
          <CodeBoxes value={code} onChange={setCode} disabled={busy} />
          <ErrorNote message={error} />
          <Button className="w-full" size="lg" busy={busy} type="submit" disabled={code.length !== 6}>
            Continue
          </Button>
        </form>
        <div className="mt-4 flex items-center justify-between">
          <button type="button" className={cls(link, "py-2")} disabled={busy} onClick={back}>
            {contact.via === "phone" ? "Change number" : "Change email"}
          </button>
          <button type="button" className={cls(link, "py-2")} disabled={cooldown > 0 || busy} onClick={() => void sendCode(contact)}>
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      {eyebrow}
      <Title className={titleCls}>{returning ? "Find your profile" : "What's your phone number or email?"}</Title>
      <p className={textCls}>{returning ? "Enter the phone number or email you gave us. We'll send you a 6-digit code." : "We'll send you a 6-digit code. No password."}</p>
      <form
        className={formCls}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) void start();
        }}
      >
        <ContactField value={typed} onChange={setTyped} country={country} onCountry={setCountry} autoFocus={!compact} readOnly={busy} />
        <ErrorNote message={error} />
        <Button className="w-full" size="lg" busy={busy} type="submit">
          Continue
        </Button>
      </form>
      {foot}
      <p className="mt-4 text-center text-sm text-help">
        By continuing you agree to the{" "}
        <Link to="/terms" className="font-semibold text-navy hover:text-royal">
          Terms
        </Link>{" "}
        and{" "}
        <Link to="/privacy" className="font-semibold text-navy hover:text-royal">
          Privacy Policy
        </Link>
        , including texts and WhatsApp messages about your games.
      </p>
    </>
  );
}

/**
 * Six boxes over one real text box, so a phone can still fill in the whole
 * texted code at once, and pasting and deleting work as usual.
 */
function CodeBoxes({ value, onChange, disabled }: { value: string; onChange: (code: string) => void; disabled?: boolean }) {
  return (
    <div className="group relative">
      <div aria-hidden="true" className="grid grid-cols-6 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <span
            key={i}
            className={cls(
              "flex h-[62px] items-center justify-center rounded-2xl border bg-white text-[26px] font-extrabold text-navy",
              i === Math.min(value.length, 5) ? "border-line-strong group-focus-within:border-2 group-focus-within:border-royal" : "border-line-strong",
            )}
          >
            {value[i] ?? ""}
          </span>
        ))}
      </div>
      <input
        aria-label="6-digit code"
        className="absolute inset-0 h-full w-full cursor-text bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        value={value}
        readOnly={disabled}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))}
        autoFocus
      />
    </div>
  );
}
