import { GENDERS, genderMeta } from "../../shared/genders";
import type { Gender } from "../../shared/genders";
import { cls } from "./ui";

/** Compact woman / man picker — just the emoji (native select: one tap on a phone). */
export function GenderSelect({
  value,
  onChange,
  busy = false,
  label = "Gender",
}: {
  value: Gender | null;
  onChange: (gender: Gender | null) => void;
  busy?: boolean;
  label?: string;
}) {
  const meta = genderMeta(value);
  return (
    <select
      aria-label={label}
      title="Woman / man — used for mixed pairs"
      disabled={busy}
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value === "woman" || e.target.value === "man" ? e.target.value : null)}
      // Icon-sized: no arrow, just the emoji — a roster row has room for the name, not for a wide picker.
      style={{ textAlignLast: "center" }}
      className={cls(
        "h-7 w-9 shrink-0 appearance-none rounded-full border px-0 text-center text-sm outline-none focus:ring-2 focus:ring-royal/30 disabled:opacity-50",
        meta ? "border-line bg-canvas text-navy" : "border-dashed border-line-strong bg-white text-muted",
      )}
    >
      <option value="">⚥</option>
      {GENDERS.map((g) => (
        <option key={g.value} value={g.value} aria-label={g.label}>
          {g.emoji}
        </option>
      ))}
    </select>
  );
}

export function GenderBadge({ gender, className }: { gender: Gender | null; className?: string }) {
  const meta = genderMeta(gender);
  if (!meta) return null;
  return (
    <span className={cls("text-sm leading-none", className)} title={meta.label} aria-label={meta.label}>
      {meta.emoji}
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
              big ? "h-[52px] flex-1 justify-center rounded-2xl text-[17px]" : "h-10 gap-1.5 rounded-full px-4 text-sm",
              on ? "border-royal bg-royal text-white" : "border-line bg-white text-navy hover:border-line-strong",
            )}
          >
            {big ? g.label : `${g.emoji} ${g.label}`}
          </button>
        );
      })}
    </div>
  );
}
