import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { isNewcomer } from "../../shared/activate";
import type { ClaimInfo } from "../../shared/claim";
import { canTextSignInCode, formatPhone, normalizePhone } from "../../shared/phone";
import { Api, withTimeout } from "../lib/api";
import { authClient } from "../lib/auth";
import { BigField, BigInput, bigBoxCls } from "./bigForm";
import { PhoneField } from "./PhoneField";
import { Button, Card, ErrorNote, cls } from "./ui";

type AuthResult = { error: { message?: string } | null };

const linkButton = "block w-full py-2 text-center font-bold text-royal hover:text-royal-dark disabled:text-muted";

/** The one thing to do on the claim page, for wherever this person stands. */
export function ClaimBox({ code, info, onStart, onChange }: { code: string; info: ClaimInfo; onStart: () => void; onChange: () => void }) {
  // Asks for what's missing, or shows the whole profile to look over.
  const profile = `/activate?next=${encodeURIComponent(`/join/${code}`)}`;
  return (
    <Card className="shadow-lg">
      {info.stage === "out" && <SignIn profile={profile} onStart={onStart} />}
      {info.stage === "unknown" && <NoMatch code={code} info={info} profile={profile} onStart={onStart} onChange={onChange} />}
      {info.stage === "waiting" && (
        <>
          <h2 className="text-xl font-black text-navy">We're checking it's you</h2>
          <p className="mt-1 text-help">The organizer has your request. Once they say yes, your points are yours. Come back to this link to see.</p>
        </>
      )}
      {info.stage === "known" && (
        <>
          <h2 className="text-xl font-black text-navy">{info.you ? "We found you" : "You're signed in"}</h2>
          <p className="mb-4 mt-1 text-help">{info.you ? "Your points are yours. Now check your profile." : "Check that your profile is right."}</p>
          <Link to={profile} onClick={onStart} className="block">
            <Button className="w-full" size="lg">
              Check my profile
            </Button>
          </Link>
        </>
      )}
    </Card>
  );
}

/** Number or email, then the code. Nothing here says whether we know them: that waits for the code. */
function SignIn({ profile, onStart }: { profile: string; onStart: () => void }) {
  const [via, setVia] = useState<"phone" | "email">("phone");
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
  const send = () =>
    run(async () => {
      if (via === "phone" && !canTextSignInCode(phone)) throw new Error("Enter your mobile number, area code first.");
      if (via === "email" && !/^\S+@\S+\.\S+$/.test(mail)) throw new Error("Enter your email.");
      const res = await withTimeout<AuthResult>(
        via === "phone"
          ? authClient.phoneNumber.sendOtp({ phoneNumber: phone })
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
      const known = await Api.me().then(
        (me) => !isNewcomer(me.user),
        () => false, // this page works it out again when it reloads
      );
      if (!known) return window.location.reload();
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
            Sent to <b className="text-navy">{via === "phone" ? formatPhone(phone) : mail}</b>.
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
      </form>
    );
  }
  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void send();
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
      <Button className="w-full" size="lg" type="submit" busy={busy}>
        {via === "phone" ? "Text me a code" : "Email me a code"}
      </Button>
      <button type="button" className={linkButton} onClick={() => (setVia(via === "phone" ? "email" : "phone"), setError(null))}>
        {via === "phone" ? "Use my email instead" : "Use my mobile number instead"}
      </button>
      <p className="text-center text-sm text-help">
        New here? Start the same way. By continuing you agree to the{" "}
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

/** Signed in, but nobody has this number or email: either they're new, or we have a different one for them. */
function NoMatch({ code, info, profile, onStart, onChange }: { code: string; info: ClaimInfo; profile: string; onStart: () => void; onChange: () => void }) {
  const [played, setPlayed] = useState(false);
  const [player, setPlayer] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const free = info.players.filter((p) => !p.claimed).sort((a, b) => a.name.localeCompare(b.name));

  if (!played) {
    return (
      <>
        <h2 className="text-xl font-black text-navy">Have you played with us before?</h2>
        <p className="mb-4 mt-1 text-help">You're signed in, but we don't have any games under this number or email.</p>
        <Link to={profile} onClick={onStart} className="block">
          <Button className="w-full" size="lg">
            No, I'm new
          </Button>
        </Link>
        <Button className="mt-2 w-full" size="lg" variant="secondary" onClick={() => setPlayed(true)}>
          Yes, find my points
        </Button>
      </>
    );
  }
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!player) return setError("Pick your name from the list.");
    setBusy(true);
    setError(null);
    try {
      await Api.requestClaim(code, player, name);
      onChange();
    } catch (e2) {
      setError((e2 as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form noValidate className="space-y-4" onSubmit={(e) => void send(e)}>
      <div>
        <h2 className="text-xl font-black text-navy">Which one is you?</h2>
        <p className="mt-1 text-help">We have a different number or email for you. The organizer will check it's you and switch it.</p>
      </div>
      <BigField label="Your name on the list">
        <select value={player} onChange={(e) => setPlayer(e.target.value)} className={cls(bigBoxCls, "w-full")}>
          <option value="">Pick your name</option>
          {free.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}, {p.points} points
            </option>
          ))}
        </select>
      </BigField>
      <BigField label="Your full name">
        <BigInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
      </BigField>
      <ErrorNote message={error} />
      <Button className="w-full" size="lg" type="submit" busy={busy}>
        Ask the organizer
      </Button>
      <button type="button" className={linkButton} onClick={() => (setPlayed(false), setError(null))}>
        Back
      </button>
    </form>
  );
}
