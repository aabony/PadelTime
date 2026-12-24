import { useEffect, useRef, useState } from "react";
import type { ClaimPlayer } from "../../shared/claim";
import { canTextSignInCode, formatPhone, normalizePhone } from "../../shared/phone";
import { Api, withTimeout } from "../lib/api";
import { authClient } from "../lib/auth";
import { BigField, BigInput } from "./bigForm";
import { PhoneField } from "./PhoneField";
import { Button, ErrorNote } from "./ui";

type Step = "phone" | "code" | "ask" | "sent";

/** Proving a name on the list is yours: your own number, then the code texted to it. */
export function ClaimSheet({
  code: invite,
  player,
  onClose,
  onStart,
}: {
  code: string;
  player: ClaimPlayer;
  onClose: () => void;
  onStart: () => void;
}) {
  const [step, setStep] = useState<Step>("phone");
  const [entry, setEntry] = useState("");
  const [name, setName] = useState("");
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verifying = useRef(false);
  const phone = normalizePhone(entry);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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

  const text = async () => {
    const res = await withTimeout<{ error: { message?: string } | null }>(authClient.phoneNumber.sendOtp({ phoneNumber: phone }));
    if (res.error) throw new Error(res.error.message ?? "Couldn't send the code. Try again.");
  };
  const check = () =>
    run(async () => {
      if (!canTextSignInCode(phone)) throw new Error("Enter your mobile number, area code first.");
      if (!(await Api.checkClaim(invite, player.id, phone)).match) return setStep("ask");
      await text();
      setOtp("");
      setStep("code");
    });
  const verify = (value: string) => {
    if (verifying.current) return;
    verifying.current = true;
    void run(async () => {
      const res = await withTimeout<{ error: { message?: string } | null }>(authClient.phoneNumber.verify({ phoneNumber: phone, code: value }));
      if (res.error) {
        setOtp("");
        const why = res.error.message;
        throw new Error(!why || /^invalid otp$/i.test(why) ? "That code isn't right. Check it and try again." : why);
      }
      onStart();
      // A full page load, so the app starts out signed in.
      window.location.assign(`/activate?next=${encodeURIComponent(`/join/${invite}`)}`);
    }).finally(() => {
      verifying.current = false;
    });
  };
  const askOrganizer = () =>
    run(async () => {
      await Api.requestClaim(invite, player.id, name, phone);
      setStep("sent");
    });

  const title = { phone: `Are you ${player.name}?`, code: "Enter the code", ask: "We have a different number", sent: "Request sent" }[step];
  const linkButton = "block w-full py-2 text-center font-bold text-royal hover:text-royal-dark disabled:text-muted";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-navy/50 p-3 backdrop-blur-sm sm:items-center" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="claim-title"
        className="mb-[env(safe-area-inset-bottom)] w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="claim-title" className="text-2xl font-black leading-tight tracking-tight text-navy">
          {title}
        </h2>
        <form
          noValidate
          className="mt-2 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (step === "phone") void check();
            else if (step === "code" && otp.length === 6) verify(otp);
            else if (step === "ask") void askOrganizer();
          }}
        >
          {step === "phone" && (
            <>
              <p className="text-help">
                {player.points} points from {player.games} game{player.games === 1 ? "" : "s"}. Enter your mobile number and we'll text you a code to make sure it's you.
              </p>
              <PhoneField big autoFocus value={entry} onChange={setEntry} autoComplete="tel" />
            </>
          )}
          {step === "code" && (
            <>
              <p className="text-help">
                Sent to <b className="text-navy">{formatPhone(phone)}</b>.
              </p>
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
            </>
          )}
          {step === "ask" && (
            <>
              <p className="text-help">
                {formatPhone(phone)} isn't the number on this profile. If you're {player.name.replace(/\.$/, "")}, ask the organizer to switch it to this one.
              </p>
              <BigField label="Your full name">
                <BigInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" autoFocus />
              </BigField>
            </>
          )}
          {step === "sent" && <p className="text-help">The organizer will check it's you. Once they say yes, come back to this link and claim your name with {formatPhone(phone)}.</p>}
          <ErrorNote message={error} />
          {step === "sent" ? (
            <Button className="w-full" size="lg" type="button" onClick={onClose}>
              Done
            </Button>
          ) : (
            <Button className="w-full" size="lg" type="submit" busy={busy} disabled={step === "code" && otp.length !== 6}>
              {{ phone: "Text me a code", code: "Claim my profile", ask: "Ask the organizer" }[step]}
            </Button>
          )}
          {step === "code" && (
            <button type="button" className={linkButton} disabled={busy} onClick={() => void run(text)}>
              Send a new code
            </button>
          )}
          {(step === "ask" || step === "code") && (
            <button type="button" className={linkButton} onClick={() => (setStep("phone"), setError(null))}>
              Try another number
            </button>
          )}
          {step === "phone" && (
            <button type="button" className={linkButton} onClick={onClose}>
              That's not me
            </button>
          )}
        </form>
      </div>
    </div>
  );
}
