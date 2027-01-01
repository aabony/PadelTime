import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LogoOnBlue } from "../App";
import { LegalFooter } from "../components/LegalFooter";
import { PageSpinner } from "../components/ui";
import { Api, ApiError } from "../lib/api";

// /confirm-email: where the button in the confirmation email leads. Opening it
// confirms the address; no sign-in, since people open email on any device.

type State = "working" | "done" | "expired" | "offline";

const COPY = {
  done: { title: "You're on the list", text: "We'll email you when a new BH Padel game opens. See you on court.", to: "/app", label: "See the games" },
  expired: { title: "This link has expired", text: "Sign in and we'll email you a fresh one.", to: "/texts", label: "Get a new link" },
  offline: { title: "We couldn't confirm that", text: "Check your connection and try again.", to: "", label: "Try again" },
};

export function ConfirmEmailPage() {
  const [state, setState] = useState<State>("working");
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    Api.confirmGameEmail(new URLSearchParams(window.location.search).get("t") ?? "").then(
      () => setState("done"),
      (e) => setState(e instanceof ApiError && e.status === 400 ? "expired" : "offline"),
    );
  }, []);
  const copy = state === "working" ? null : COPY[state];
  const go = "flex h-14 w-full items-center justify-center rounded-2xl bg-royal text-lg font-bold text-white hover:bg-royal-dark";
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <div className="relative overflow-hidden bg-royal pb-52 pt-8">
        <Court />
        <div className="relative mx-auto w-fit">
          <LogoOnBlue />
        </div>
      </div>
      <main className="mx-auto -mt-28 w-full max-w-md flex-1 px-4">
        <div className="relative rounded-3xl bg-white px-6 pb-7 pt-24 text-center shadow-lg" role="status">
          <Ball check={state === "done"} className="absolute -top-16 left-1/2 w-36 -translate-x-1/2" />
          {copy ? (
            <>
              <h1 className="text-3xl font-black leading-tight tracking-tight text-navy">{copy.title}</h1>
              <p className="mx-auto mb-6 mt-2 max-w-xs text-[17px] leading-relaxed text-ink">{copy.text}</p>
              {copy.to ? (
                <Link to={copy.to} className={go}>
                  {copy.label}
                </Link>
              ) : (
                <button type="button" className={go} onClick={() => window.location.reload()}>
                  {copy.label}
                </button>
              )}
              {state === "done" && (
                <p className="mt-4 text-sm text-help">
                  Changed your mind?{" "}
                  <Link to="/texts" className="font-semibold text-navy underline">
                    Choose how you hear from us
                  </Link>
                </p>
              )}
            </>
          ) : (
            <PageSpinner />
          )}
        </div>
        <LegalFooter className="my-8" />
      </main>
    </div>
  );
}

function Court() {
  return (
    <svg viewBox="0 0 520 220" preserveAspectRatio="xMidYMax slice" aria-hidden className="absolute inset-0 h-full w-full" fill="none" stroke="#fff" strokeOpacity=".28" strokeWidth="3.5">
      <path d="M-400 190H920M105 80H415M105 80L20 300M415 80L500 300" />
    </svg>
  );
}

/** The ball from the email, with its check mark once it's done. */
function Ball({ check, className }: { check: boolean; className?: string }) {
  return (
    <svg viewBox="-70 -70 140 140" aria-hidden className={className}>
      <clipPath id="confirm-ball">
        <circle r="62" />
      </clipPath>
      <circle r="68" fill="#fff" />
      <circle r="62" fill="#D9FB45" />
      <g clipPath="url(#confirm-ball)" fill="none" stroke="#fff" strokeWidth="6">
        <circle cx="-85" cy="-22" r="48" />
        <circle cx="84" cy="22" r="48" />
      </g>
      {check && <path d="M-26 2l19 19 35-40" fill="none" stroke="#0F1D35" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}
