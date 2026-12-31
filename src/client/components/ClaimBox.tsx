import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { canTextSignInCode, formatPhone, normalizePhone } from "../../shared/phone";
import { withTimeout } from "../lib/api";
import { authClient, sendPhoneCode } from "../lib/auth";
import { SMS_INSTEAD, SendCodeButtons, sentWhere } from "./CodeChoice";
import type { CodeVia } from "../../shared/phone";
import { BigInput } from "./bigForm";
import { PhoneField } from "./PhoneField";
import { Button, Card, ErrorNote } from "./ui";

type AuthResult = { error: { message?: string } | null };

const linkButton = "block w-full py-2 text-center font-bold text-royal hover:text-royal-dark disabled:text-muted";

/** The one thing to do on the claim page: sign in, or look over the profile that opened. */
export function ClaimBox({ code, you, signedIn, onStart }: { code: string; you: boolean; signedIn: boolean; onStart: () => void }) {
  // Asks for what's missing, or shows the whole profile to look over. New people sign up there.
  const profile = `/activate?next=${encodeURIComponent(`/join/${code}`)}`;
  return (
    <Card className="shadow-lg">
      {signedIn ? (
        <>
          <h2 className="text-xl font-black text-navy">{you ? "We found you" : "You're signed in"}</h2>
          <p className="mb-4 mt-1 text-help">{you ? "Your points are yours. Now check your profile." : "Now check your profile."}</p>
          <Link to={profile} onClick={onStart} className="block">
            <Button className="w-full" size="lg">
              Check my profile
            </Button>
          </Link>
        </>
      ) : (
        <SignIn profile={profile} onStart={onStart} />
      )}
    </Card>
  );
}

/** Number or email, then the code. Nothing here says whether we know them: that waits for the code. */
function SignIn({ profile, onStart }: { profile: string; onStart: () => void }) {
  const [via, setVia] = useState<"phone" | "email">("phone");
  const [codeVia, setCodeVia] = useState<CodeVia>("whatsapp");
  const [step, setStep] = useState<"start" | "code">("start");
  const [number, setNumber] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifying = useRef(false);
  const phone = normalizePhone(number);
  const mail = email.trim().toLowerCase();

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const send = (by: CodeVia = codeVia) =>
    run(async () => {
      setCodeVia(by);
      if (via === "phone" && !canTextSignInCode(phone)) throw new Error("Enter your mobile number, area code first.");
      if (via === "email" && !/^\S+@\S+\.\S+$/.test(mail)) throw new Error("Enter your email.");
      const res = await withTimeout<AuthResult>(
        via === "phone"
          ? sendPhoneCode(phone, by)
          : authClient.emailOtp.sendVerificationOtp({ email: mail, type: "sign-in" }),
      );
      if (res.error) throw new Error(res.error.message ?? "Couldn't send the code. Try again.");
      setOtp("");
      setStep("code");
      setWait(30);
    });
  const verify = (value: string) => {
    if (verifying.current) return;
    verifying.current = true;
    void run(async () => {
      const res = await withTimeout<AuthResult>(
        via === "phone" ? authClient.phoneNumber.verify({ phoneNumber: phone, code: value }) : authClient.signIn.emailOtp({ email: mail, otp: value }),
      );
      if (res.error) {
        setOtp("");
        const why = res.error.message;
        throw new Error(!why || /^invalid otp$/i.test(why) ? "That code isn't right. Check it and try again." : why);
      }
      // A full page load either way, so the app starts out signed in.
      onStart();
      window.location.assign(profile);
    }).finally(() => {
      verifying.current = false;
    });
  };

  if (step === "code") {
    return (
      <form
        noValidate
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (otp.length === 6) verify(otp);
        }}
      >
        <div>
          <h2 className="text-xl font-black text-navy">Enter the code</h2>
          <p className="mt-1 break-words text-help">
            {sentWhere(via === "phone" ? codeVia : null)} <b className="text-navy">{via === "phone" ? formatPhone(phone) : mail}</b>.
          </p>
        </div>
        <BigInput
          aria-label="6-digit code"
          className="text-center text-2xl! font-extrabold tracking-[0.35em]"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={otp}
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setOtp(v);
            if (v.length === 6) verify(v);
          }}
        />
        <ErrorNote message={error} />
        <Button className="w-full" size="lg" type="submit" busy={busy} disabled={otp.length !== 6}>
          Continue
        </Button>
        <div className="flex gap-2">
          <button type="button" className={linkButton} onClick={() => (setStep("start"), setError(null))}>
            {via === "phone" ? "Change number" : "Change email"}
          </button>
          <button type="button" className={linkButton} disabled={busy || wait > 0} onClick={() => void send()}>
            {wait > 0 ? `Resend in ${wait}s` : "Resend code"}
          </button>
        </div>
        {via === "phone" && codeVia === "whatsapp" && (
          <button type="button" className={linkButton} disabled={busy} onClick={() => void send("sms")}>
            {SMS_INSTEAD}
          </button>
        )}
      </form>
    );
  }
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send("whatsapp");
      }}
    >
      <h2 className="text-xl font-black text-navy">{via === "phone" ? "What's your mobile number?" : "What's your email?"}</h2>
      {via === "phone" ? (
        <PhoneField big value={number} onChange={setNumber} autoComplete="tel" />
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
          autoFocus
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      )}
      <ErrorNote message={error} />
      {via === "phone" ? (
        <SendCodeButtons busy={busy} onText={() => void send("sms")} />
      ) : (
        <Button className="w-full" size="lg" type="submit" busy={busy}>
          Email me a code
        </Button>
      )}
      <button type="button" className={linkButton} onClick={() => (setVia(via === "phone" ? "email" : "phone"), setError(null))}>
        {via === "phone" ? "Use my email instead" : "Use my mobile number instead"}
      </button>
      <p className="text-center text-sm text-help">
        By continuing you agree to the{" "}
        <Link to="/terms" className="font-semibold text-navy">
          Terms
        </Link>{" "}
        and{" "}
        <Link to="/privacy" className="font-semibold text-navy">
          Privacy Policy
        </Link>
        , including texts and WhatsApp messages about your games.
      </p>
    </form>
  );
}
