import { useState } from "react";
import { Button, Stepper } from "./ui";

// Either team's − / + drives both numbers: the two always add up to the total,
// because Americano matches are a fixed number of rally points.
export function ScoreEntry({
  total,
  teamA,
  teamB,
  initialA,
  onSubmit,
  busy,
  submitLabel = "Submit score",
  decider = false,
}: {
  total: number;
  teamA: string;
  teamB: string;
  initialA?: number | null;
  onSubmit: (scoreA: number, scoreB: number) => void;
  busy?: boolean;
  submitLabel?: string;
  /** A finals game needs a winner: level scores are settled by one more point. */
  decider?: boolean;
}) {
  const [a, setA] = useState(Math.min(total, initialA ?? Math.floor(total / 2)));
  const b = total - a;
  const level = decider && a === b;
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 break-words text-sm font-bold text-navy">{teamA}</span>
        <Stepper label={`score, ${teamA}`} value={a} onChange={setA} min={0} max={total} big />
      </div>
      <div className="flex items-center justify-between gap-3">
        <span className="min-w-0 flex-1 break-words text-sm font-bold text-navy">{teamB}</span>
        <Stepper label={`score, ${teamB}`} value={b} onChange={(v) => setA(total - v)} min={0} max={total} big />
      </div>
      {level ? (
        <div className="space-y-2 rounded-2xl bg-canvas p-3">
          <p className="text-center font-bold text-navy">Level at {a}. One more point decides it. Who won it?</p>
          <Button className="w-full" size="lg" busy={busy} onClick={() => onSubmit(a + 1, b)}>
            {teamA} · {a + 1}–{b}
          </Button>
          <Button className="w-full" size="lg" busy={busy} onClick={() => onSubmit(a, b + 1)}>
            {teamB} · {b + 1}–{a}
          </Button>
        </div>
      ) : (
        <Button className="w-full" size="lg" busy={busy} onClick={() => onSubmit(a, b)}>
          {submitLabel} · {a}–{b}
        </Button>
      )}
    </div>
  );
}
