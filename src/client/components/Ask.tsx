import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { Button } from "./ui";

export interface Question {
  title: string;
  /** What happens, in a sentence or two. */
  body?: ReactNode;
  /** The button that goes ahead, named for what it does ("Undo round 4", not "OK"). */
  yes: string;
  no?: string;
  /** Loses something or can't be taken back: the button is red. */
  danger?: boolean;
}

type Open = Question & { answer: (a: boolean | null) => void };

let show: ((q: Open) => void) | null = null;

/**
 * Asks before doing something, in the app's own style instead of the browser's
 * pop-up. True and false are the two buttons; null means they closed it without
 * choosing, which should always change nothing.
 */
export function ask(q: Question): Promise<boolean | null> {
  return new Promise((answer) => {
    if (show) show({ ...q, answer });
    else answer(null);
  });
}

/** Where the questions appear. Rendered once, in App. */
export function AskHost() {
  const [q, setQ] = useState<Open | null>(null);
  const id = useId();
  useEffect(() => {
    show = (next) =>
      setQ((before) => {
        before?.answer(null);
        return next;
      });
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (!q) return;
    const back = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      q.answer(null);
      setQ(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      back?.focus?.();
    };
  }, [q]);
  if (!q) return null;
  const done = (a: boolean | null) => {
    q.answer(a);
    setQ(null);
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-navy/50 p-3 backdrop-blur-sm sm:items-center" onClick={() => done(null)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={`${id}-t`}
        aria-describedby={q.body ? `${id}-b` : undefined}
        className="mb-[env(safe-area-inset-bottom)] w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={`${id}-t`} className="text-xl font-black leading-tight tracking-tight text-navy">
          {q.title}
        </h3>
        {q.body && (
          <p id={`${id}-b`} className="mt-2 text-[15px] leading-relaxed text-help">
            {q.body}
          </p>
        )}
        <div className="mt-5 space-y-2">
          <Button className="w-full" size="lg" variant={q.danger ? "danger" : "primary"} onClick={() => done(true)}>
            {q.yes}
          </Button>
          <Button className="w-full" size="lg" variant="ghost" autoFocus onClick={() => done(false)}>
            {q.no ?? "Not now"}
          </Button>
        </div>
      </div>
    </div>
  );
}
