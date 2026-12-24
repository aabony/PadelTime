import { useState } from "react";
import { authClient } from "../lib/auth";
import { withTimeout } from "../lib/api";
import { BigFieldGroup, BigInput, Help } from "./bigForm";
import { Button, ErrorNote } from "./ui";

type Result = { error: { message?: string } | null };

/**
 * For an account that signs in by text and has no email yet. The address only
 * counts once the code sent to it is typed in: an email is a way to sign in,
 * so a typo would hand the account to a stranger. Saves by itself; it sits
 * inside the profile form, so its buttons never submit that form.
 */
export function EmailAdder({ onAdded }: { onAdded: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const attempt = async (work: () => Promise<Result>, fallback: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const res = await withTimeout(work());
      if (res.error) setError(res.error.message ?? fallback);
      return !res.error;
    } catch {
      setError(fallback);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const send = async () => {
    const newEmail = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(newEmail)) {
      setError("That email doesn't look right");
      return;
    }
    if (await attempt(() => authClient.emailOtp.requestEmailChange({ newEmail }), "Couldn't send the code. Try again.")) {
      setSentTo(newEmail);
      setCode("");
    }
  };
  const confirm = async (otp: string) => {
    if (!sentTo) return;
    if (await attempt(() => authClient.emailOtp.changeEmail({ newEmail: sentTo, otp }), "That code didn't work. Try again.")) onAdded(sentTo);
    else setCode("");
  };
  /** Enter does this box's action, not the whole form's. */
  const onEnter = (act: () => void) => (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (!busy) act();
  };

  return (
    <BigFieldGroup label="Email (optional)">
      {sentTo ? (
        <div className="space-y-2">
          <p className="text-sm text-help">
            Type the 6-digit code we sent to <b className="break-all text-navy">{sentTo}</b>.
          </p>
          <BigInput
            aria-label="Email code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={code}
            disabled={busy}
            autoFocus
            placeholder="••••••"
            className="text-center font-black tracking-[0.4em]"
            onKeyDown={onEnter(() => code.length === 6 && void confirm(code))}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "");
              setCode(digits);
              if (digits.length === 6) void confirm(digits);
            }}
          />
          <Help>No code after a minute? Check your spam. That email may also already be on another BH Padel account.</Help>
          <button
            type="button"
            className="text-sm font-semibold text-royal"
            onClick={() => {
              setSentTo(null);
              setError(null);
            }}
          >
            Use a different email
          </button>
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            <BigInput
              aria-label="Email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              value={email}
              placeholder="you@example.com"
              className="flex-1"
              onKeyDown={onEnter(() => void send())}
              onChange={(e) => {
                setEmail(e.target.value);
                setError(null);
              }}
            />
            <Button type="button" variant="secondary" className="h-[52px] shrink-0" busy={busy} disabled={!email.trim()} onClick={() => void send()}>
              Send code
            </Button>
          </div>
          <Help className="mt-1.5">A second way to sign in. We'll email you a code to confirm it.</Help>
        </>
      )}
      {error && (
        <div className="mt-2">
          <ErrorNote message={error} />
        </div>
      )}
    </BigFieldGroup>
  );
}
