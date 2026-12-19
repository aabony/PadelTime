import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Api, ApiError, withTimeout } from "../lib/api";
import { Button, Card, ErrorNote, Field, Input } from "../components/ui";
import { canTextSignInCode, formatPhone, normalizePhone, phoneProblem } from "../../shared/phone";
import { Logo } from "../App";
import { safeNext } from "./ProfilePage";

// Passwordless sign-in: a 6-digit code by text (the default) or by email.
// Accounts are created on
// the first code; a new player then fills in their profile (/profile) before
// landing where they were headed. /login, /register and /admin share this
// screen — "admin" additionally checks the account may run tournaments.

export type AuthMode = "login" | "register" | "admin";

type Via = "phone" | "email";

const COPY: Record<AuthMode, { title: string; blurb: (how: string) => string; foot: (what: string) => string }> = {
  register: {
    title: "Register to play",
    blurb: (how) => `No passwords — we'll ${how} you a 6-digit code. Then a few details so the organizer can place you.`,
    foot: (what) => `Already registered? Use the same ${what} — one code signs you in.`,
  },
  login: {
    title: "Sign in",
    blurb: (how) => `No passwords here — we'll ${how} you a 6-digit code. New players get an account automatically.`,
    foot: () => "One code signs you in and creates your account if you're new.",
  },
  admin: {
    title: "Admin sign in",
    blurb: () => "For whoever runs the tournaments. Same code as everyone else; only admin accounts get the organizer tools.",
    foot: () => "Just here to play? Use Sign in instead.",
  },
};


export function AuthPage({ mode }: { mode: AuthMode }) {
  const [step, setStep] = useState<"start" | "code" | "notAdmin">("start");
  // One box: an email address or a mobile number. An "@" means email; anything else is a phone.
  const [entry, setEntry] = useState("");
  const via: Via = entry.includes("@") ? "email" : "phone";
  const email = entry;
  const phone = normalizePhone(entry);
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

  const sendCode = async () => {
    if (!entry.trim()) {
      setError("Enter your email or mobile number");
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
    try {
      const res = await withTimeout<{ error: { message?: string } | null }>(
        via === "phone"
          ? authClient.phoneNumber.sendOtp({ phoneNumber: phone })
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
      setError(res.error.message ?? "That code didn't work — try again");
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
      if (!me.user.profileComplete) {
        enter(`/profile?next=${encodeURIComponent(next)}`);
        return;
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

  return (
    <div className="flex min-h-dvh items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex justify-center">
          <Logo to="/" />
        </div>
        <Card>
          {step === "start" && (
            <>
              <h1 className="mb-1 text-xl font-black text-navy">{copy.title}</h1>
              <p className="mb-5 text-sm text-muted">{copy.blurb("text or email")}</p>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendCode();
                }}
              >
                <Field label="Email or mobile number">
                  <Input
                    type="text"
                    value={entry}
                    onChange={(e) => setEntry(e.target.value)}
                    placeholder="you@example.com or 512 555 0123"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    required
                    autoFocus
                  />
                </Field>
                <ErrorNote message={error} />
                <Button className="w-full" size="lg" busy={busy} type="submit">
                  {!entry.trim() ? "Send me a code" : via === "phone" ? "Text me a code" : "Email me a code"}
                </Button>
              </form>
            </>
          )}

          {step === "code" && (
            <>
              <h1 className="mb-1 text-xl font-black text-navy">
                {via === "phone" ? "Check your texts" : "Check your inbox"}
              </h1>
              <p className="mb-5 text-sm text-muted">
                We sent a 6-digit code to <span className="font-bold text-navy">{who}</span>.
              </p>
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (/^\d{6}$/.test(code)) void verify(code);
                }}
              >
                <Input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]*"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  placeholder="••••••"
                  className="text-center text-2xl font-black tracking-[0.5em] text-navy"
                  autoFocus
                />
                <ErrorNote message={error} />
                <Button className="w-full" size="lg" busy={busy} type="submit" disabled={code.length !== 6}>
                  {mode === "register" ? "Continue" : "Sign in"}
                </Button>
              </form>
              <div className="mt-4 flex items-center justify-between text-sm">
                <button className="font-semibold text-muted hover:text-royal" onClick={() => { setStep("start"); setError(null); }}>
                  ← Use a different one
                </button>
                <button
                  className="font-semibold text-royal hover:text-royal-dark disabled:opacity-40"
                  disabled={cooldown > 0 || busy}
                  onClick={() => void sendCode()}
                >
                  {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
                </button>
              </div>
            </>
          )}

          {step === "notAdmin" && (
            <>
              <h1 className="mb-1 text-xl font-black text-navy">This account can't run tournaments</h1>
              <p className="mb-5 text-sm text-muted">
                You're signed in as <span className="font-bold text-navy">{who}</span>, but that account isn't on the
                admin list. You can still join tournaments as a player.
              </p>
              <Button className="w-full" size="lg" onClick={() => enter("/app")}>
                Go to my tournaments
              </Button>
            </>
          )}
        </Card>
        {step === "start" && (
          <p className="mt-3 text-center text-xs text-faint">
            By continuing you agree to the{" "}
            <Link to="/terms" className="font-semibold text-muted hover:text-royal">
              Terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" className="font-semibold text-muted hover:text-royal">
              Privacy Policy
            </Link>
            , including texts and WhatsApp messages about your games.
          </p>
        )}
        {step === "start" && (
          <p className="mt-4 text-center text-xs text-faint">
            {copy.foot("email or number")}
            {mode === "admin" && (
              <>
                {" "}
                <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-royal">
                  Sign in
                </Link>
              </>
            )}
          </p>
        )}
      </div>
    </div>
  );
}
