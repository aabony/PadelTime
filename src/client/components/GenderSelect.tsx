import { GENDERS, genderMeta } from "../../shared/genders";
import type { Gender } from "../../shared/genders";
import { PlayerFace, PlayerFigure } from "./PlayerArt";
import { cls } from "./ui";

export function GenderBadge({ gender, className }: { gender: Gender | null; className?: string }) {
  const meta = genderMeta(gender);
  if (!meta) return null;
  return (
    <span className={cls("text-sm leading-none", className)} title={meta.label}>
      <PlayerFace gender={meta.value} label={meta.label} />
    </span>
  );
}

/** Two buttons for the join page / status card; `big` is the profile form's two equal halves. */
export function GenderToggle({
  value,
  onChange,
  busy = false,
  big = false,
}: {
  value: Gender | null;
  onChange: (g: Gender | null) => void;
  busy?: boolean;
  big?: boolean;
}) {
  return (
    <div className="flex gap-2" role="group" aria-label="Gender">
      {GENDERS.map((g) => {
        const on = value === g.value;
        return (
          <button
            key={g.value}
            type="button"
            aria-pressed={on}
            disabled={busy}
            onClick={() => onChange(on ? null : g.value)}
            className={cls(
              "flex items-center border font-bold transition-colors disabled:opacity-50",
              big ? "flex-1 flex-col rounded-2xl pb-2.5 pt-3 text-[17px]" : "h-10 gap-1.5 rounded-full px-4 text-sm",
              on ? "border-royal bg-royal text-white" : "border-line bg-white text-navy hover:border-line-strong",
            )}
          >
            {big ? <PlayerFigure gender={g.value} className="h-28" /> : <PlayerFace gender={g.value} />} {g.label}
          </button>
        );
      })}
    </div>
  );
}
