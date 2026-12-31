import { NTRP_LEVELS } from "../../shared/profileExtras";
import type { ProfileExtras } from "../../shared/profileExtras";
import { BigField, BigFieldGroup, BigInput, Help, bigBoxCls } from "./bigForm";
import { cls } from "./ui";

// The optional questions (src/shared/profileExtras.ts), drawn once for both
// the profile form and the "Activate your profile" steps.

type Tennis = Pick<ProfileExtras, "playsTennis" | "ntrp">;

function Choice({ on, onClick, children, className }: { on: boolean; onClick: () => void; children: string; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cls(
        "h-12 rounded-2xl border px-4 font-bold transition-colors",
        on ? "border-royal bg-royal text-white" : "border-line-strong bg-white text-navy",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function TennisQuestion({ value, onChange }: { value: Tennis; onChange: (v: Tennis) => void }) {
  return (
    <BigFieldGroup label="Do you play tennis? (optional)">
      <div className="flex gap-2" role="group" aria-label="Do you play tennis?">
        <Choice className="flex-1" on={value.playsTennis === true} onClick={() => onChange({ playsTennis: value.playsTennis ? null : true, ntrp: null })}>
          Yes
        </Choice>
        <Choice className="flex-1" on={value.playsTennis === false} onClick={() => onChange({ playsTennis: value.playsTennis === false ? null : false, ntrp: null })}>
          No
        </Choice>
      </div>
      {value.playsTennis && (
        <label className="mt-4 block">
          <span className="mb-1.5 block text-[15px] font-bold text-navy">What's your NTRP level?</span>
          <select
            className={cls(bigBoxCls, "w-full")}
            value={value.ntrp ?? ""}
            onChange={(e) => onChange({ playsTennis: true, ntrp: e.target.value ? Number(e.target.value) : null })}
          >
            <option value="">Not sure</option>
            {NTRP_LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>
          <Help className="mt-1.5">The US tennis rating. If you don't know yours, leave it on "Not sure".</Help>
        </label>
      )}
    </BigFieldGroup>
  );
}

export function InstagramQuestion({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <BigField label="What's your Instagram? (optional)" hint="Only BH Padel's admin sees it. Other players don't.">
      <BigInput
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="@yourname"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        autoComplete="off"
      />
    </BigField>
  );
}

export function HeardFromQuestion({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <BigField label="Who invited you, or how did you hear about us? (optional)">
      <BigInput value={value} onChange={(e) => onChange(e.target.value)} placeholder="A friend's name, Instagram..." maxLength={120} autoComplete="off" />
    </BigField>
  );
}
