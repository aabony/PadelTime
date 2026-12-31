import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authClient, sendPhoneCode } from "../lib/auth";
import { SMS_INSTEAD, SendCodeButtons, sentWhere } from "../components/CodeChoice";
import type { CodeVia } from "../../shared/phone";
import { Api, ApiError, withTimeout } from "../lib/api";
import { BigInput } from "../components/bigForm";
import { Button, Card, ErrorNote, cls } from "../components/ui";
import { PhoneField } from "../components/PhoneField";
import { NightStrip, inviteCode } from "../components/NightStrip";
import { canTextSignInCode, formatPhone, normalizePhone, phoneProblem } from "../../shared/phone";
import { activateSteps, isNewcomer } from "../../shared/activate";
import { Logo } from "../App";
import { safeNext } from "./ProfilePage";

// Passwordless sign-in: a 6-digit code by text (the default) or by email.
// Accounts are created on
// the first code; a new player then fills in their profile (/profile) before
// landing where they were headed. /login, /register and /admin share this
// screen — "admin" additionally checks the account may run tournaments.

export type AuthMode = "login" | "register" | "admin";

type Via = "phone" | "email";

const COPY: Record<AuthMode, { title: string; foot: string }> = {
  register: { title: "Sign up", foot: "Already signed up? Use the same number or email." },
  login: { title: "Sign in", foot: "New here? This also creates your account." },
  admin: { title: "Admin sign in", foot: "Just here to play?" },
};


export function AuthPage({ mode }: { mode: AuthMode }) {
  const [step, setStep] = useState<"start" | "code" | "notAdmin">("start");
  // The mobile number comes first (the organizer needs it anyway); email is one tap away.
  const [via, setVia] = useState<Via>("phone");
  const [codeVia, setCodeVia] = useState<CodeVia>("whatsapp");
  const [email, setEmail] = useState("");
  const [phoneEntry, setPhoneEntry] = useState("");
  const phone = normalizePhone(phoneEntry);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const verifying = useRef(false);
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"), "/app");
  const copy = COPY[mode];

  // A full page load after sign-in guarantees the app boots with a fresh
  // session read — an in-app navigate can race the cached "no session"
  // state and bounce straight back to login.
  const enter = (to = next) => window.location.replace(to);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Whatever happens to a request — a slow network, a dropped connection, a
  // thrown error — the button comes back with a message. It never just spins.
  const problem = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

  const cleanEmail = () => email.trim().toLowerCase();
  // Who the code went to, for reading: "+1 (512) 555-0123" or the email.
  const who = via === "phone" ? formatPhone(phone) : email.trim();

  const sendCode = async (by: CodeVia = codeVia) => {
    if (via === "email" ? !email.trim() : !phone) {
      setError(via === "email" ? "Enter your email" : "Enter your mobile number");
      return;
    }
    if (via === "phone" && !canTextSignInCode(phone)) {
      setError(
        (phone.startsWith("+") && phoneProblem(phone)) ||
          "Enter a 10-digit US mobile number, or + and the country code for anywhere else. Or use your email.",
      );
      return;
    }
    setBusy(true);
    setError(null);
    setCodeVia(by);
    try {
      const res = await withTimeout<{ error: { message?: string } | null }>(
        via === "phone"
          ? sendPhoneCode(phone, by)
          : authClient.emailOtp.sendVerificationOtp({ email: cleanEmail(), type: "sign-in" }),
      );
      if (res.error) {
        setError(res.error.message ?? "Couldn't send the code — try again");
      } else {
        setStep("code");
        setCode("");
        setCooldown(30);
      }
    } catch (e) {
      setError(problem(e, "Couldn't send the code — check your connection and try again"));
    } finally {
      setBusy(false);
    }
  };

  const verify = async (otp: string) => {
    if (verifying.current) return;
    verifying.current = true;
    setBusy(true);
    setError(null);
    let res: { error: { message?: string } | null };
    try {
      res = await withTimeout<{ error: { message?: string } | null }>(
        via === "phone"
          ? authClient.phoneNumber.verify({ phoneNumber: phone, code: otp })
          : authClient.signIn.emailOtp({ email: cleanEmail(), otp }),
      );
    } catch (e) {
      setBusy(false);
      verifying.current = false;
      setError(problem(e, "Couldn't check the code — check your connection and try again"));
      return;
    }
    if (res.error) {
      setBusy(false);
      verifying.current = false;
      // "Invalid OTP" means nothing to a player; other messages (expired, too many tries) are kept.
      const why = res.error.message;
      setError(!why || /^invalid otp$/i.test(why) ? "That code isn't right. Check it and try again." : why);
      setCode("");
      return;
    }
    try {
      const me = await Api.me();
      if (mode === "admin" && !me.user.isAdmin) {
        setBusy(false);
        verifying.current = false;
        setStep("notAdmin");
        return;
      }
      // Headed for the profile already, or home, where the missing steps open by themselves.
      if (activateSteps(me.user, true).length > 0 && !/^\/(activate|profile)(\?|$)/.test(next)) {
        if (isNewcomer(me.user)) return enter(`/profile?next=${encodeURIComponent(next)}`);
        // On the way to a night: only what's required to join it.
        if (next !== "/app") return enter(`/activate?required=1&next=${encodeURIComponent(next)}`);
      }
    } catch {
      // If the profile check itself fails, the home screen asks again.
    }
    enter();
  };

  // Auto-verify the moment 6 digits are in.
  useEffect(() => {
    if (step === "code" && /^\d{6}$/.test(code)) void verify(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, step]);

  const forNight = inviteCode(next) != null;
  return (
    <div className="min-h-dvh bg-canvas">
      <NightStrip next={next} />
      <div className="mx-auto w-full max-w-sm px-5 pb-10 pt-8">
        {!forNight && (
          <div className="mb-10 flex">
            <Logo to="/" />
          </div>
        )}
        {step === "start" && (
          <>
            {!forNight && <p className="mb-1 font-bold text-royal">{copy.title}</p>}
            <h1 className="text-[27px] font-black leading-tight tracking-tight text-navy">
              {via === "phone" ? "What's your mobile number?" : "What's your email?"}
            </h1>
            <p className="mt-2 text-muted">We'll {via === "phone" ? "send" : "email"} you a 6-digit code. No password.</p>
            <form
              className="mt-6 space-y-5"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void sendCode("whatsapp");
              }}
            >
              {via === "phone" ? (
                <PhoneField big autoFocus value={phoneEntry} onChange={setPhoneEntry} autoComplete="tel" />
              ) : (
                <BigInput
                  aria-label="Email"
                  type="email"
                  inputMode="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                />
              )}
              <ErrorNote message={error} />
              {via === "phone" ? (
                <SendCodeButtons busy={busy} onText={() => void sendCode("sms")} />
              ) : (
                <Button className="w-full" size="lg" busy={busy} type="submit">
                  Email me a code
                </Button>
              )}
            </form>
            <button
              type="button"
              className="mt-3 block w-full py-2.5 text-center font-bold text-royal hover:text-royal-dark"
              onClick={() => {
                setVia(via === "phone" ? "email" : "phone");
                setError(null);
              }}
            >
              {via === "phone" ? "Use my email instead" : "Use my mobile number instead"}
            </button>
            <p className="mt-5 text-center text-sm text-help">
              {copy.foot}
              {mode === "admin" && (
                <>
                  {" "}
                  <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-royal">
                    Sign in
                  </Link>
                </>
              )}
            </p>
            <p className="mt-3 text-center text-sm text-help">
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
        )}

        {step === "code" && (
          <>
            <h1 className="text-[27px] font-black leading-tight tracking-tight text-navy">Enter the code</h1>
            <p className="mt-2 break-words text-muted">
              {sentWhere(via === "phone" ? codeVia : null)} <span className="font-bold text-navy">{who}</span>.
            </p>
            <form
              className="mt-6 space-y-5"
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
              <button
                type="button"
                className="py-2 font-bold text-royal hover:text-royal-dark"
                onClick={() => {
                  setStep("start");
                  setError(null);
                }}
              >
                {via === "phone" ? "Change number" : "Change email"}
              </button>
              <button
                type="button"
                className="py-2 font-bold text-royal hover:text-royal-dark disabled:font-medium disabled:text-muted"
                disabled={cooldown > 0 || busy}
                onClick={() => void sendCode()}
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
              </button>
            </div>
            {via === "phone" && codeVia === "whatsapp" && (
              <button type="button" className="mt-2 block w-full py-2 text-center font-bold text-royal hover:text-royal-dark disabled:text-muted" disabled={busy} onClick={() => void sendCode("sms")}>
                {SMS_INSTEAD}
              </button>
            )}
          </>
        )}

        {step === "notAdmin" && (
          <Card>
            <h1 className="mb-1 text-xl font-black text-navy">This account can't run tournaments</h1>
            <p className="mb-5 text-sm text-help">
              You're signed in as <span className="font-bold text-navy">{who}</span>, but that account isn't on the admin
              list. You can still join tournaments as a player.
            </p>
            <Button className="w-full" size="lg" onClick={() => enter("/app")}>
              Go to my tournaments
            </Button>
          </Card>
        )}
      </div>
    </div>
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
