import { useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { birthdayOf, birthdayText } from "../../shared/birthday";
import { NOTIFY_WAYS, TEXTS_CONSENT, TEXTS_LABEL, wantsNews } from "../../shared/gameTexts";
import type { NotifyChoice } from "../../shared/gameTexts";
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

export function InstagramQuestion({ value, onChange, hint }: { value: string; hint?: string; onChange: (v: string) => void }) {
  return (
    <BigField label="What's your Instagram? (optional)" hint={hint}>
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

/** One thing other players may see on your profile, with a switch. */
export function ShowSwitch({ label, detail, on, onChange }: { label: string; detail?: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="flex w-full items-center gap-3 rounded-2xl border border-line-strong bg-white px-4 py-3 text-left"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-bold text-navy">{label}</span>
        {detail && <span className="block break-words text-sm text-help">{detail}</span>}
      </span>
      <span aria-hidden="true" className={cls("flex h-8 w-14 shrink-0 items-center rounded-full p-1 transition-colors", on ? "justify-end bg-royal" : "justify-start bg-line-strong")}>
        <span className="size-6 rounded-full bg-white shadow-sm" />
      </span>
    </button>
  );
}

/**
 * "Notify me about new games", and underneath it which ways. Everything is off
 * until they turn it on, and SMS has its whole agreement right below it: US
 * rules for these texts ask for both. Turning the main switch off turns off all.
 * email: where the emails would go; they start once it is confirmed.
 * showAll: the ways are in view before the main switch is on (the public page).
 */
export function GameNotify({ value, onChange, email, showAll = false }: { value: NotifyChoice; email?: { address: string; confirmed: boolean }; onChange: (v: NotifyChoice) => void; showAll?: boolean }) {
  const any = wantsNews(value);
  const [open, setOpen] = useState(false);
  const on = open || any;
  return (
    <div>
      <ShowSwitch
        label={TEXTS_LABEL}
        on={on}
        onChange={(v) => {
          setOpen(v);
          if (!v && any) onChange({ gameWhatsapp: false, gameTexts: false, gameEmail: false });
        }}
      />
      {(on || showAll) && (
        <div role="group" aria-label="I prefer" className="mt-4">
          <p className="mb-2 text-[15px] font-bold text-navy">
            I prefer <span className="font-normal text-help">(pick one or more)</span>
          </p>
          <div className="space-y-2">
            {NOTIFY_WAYS.map((w) => (
              <ShowSwitch
                key={w.key}
                label={w.label}
                on={value[w.key] === true}
                onChange={(v) => {
                  setOpen(true); // the last one off doesn't fold the others away
                  onChange({ ...value, [w.key]: v });
                }}
              />
            ))}
          </div>
          {email && value.gameEmail && !email.confirmed && (
            <Help className="mt-2">
              {email.address ? (
                <>
                  We'll email <b className="break-all text-navy">{email.address}</b> a link. Tap it to confirm.
                </>
              ) : (
                "Add your email to your profile too, so we know where to write."
              )}
            </Help>
          )}
          <Help className="mt-2">
            <b className="text-navy">If you turn on SMS:</b> {TEXTS_CONSENT}{" "}
            <Link to="/terms" target="_blank" className="font-semibold text-navy underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link to="/privacy" target="_blank" className="font-semibold text-navy underline">
              Privacy Policy
            </Link>
            .
          </Help>
        </div>
      )}
    </div>
  );
}

/** Where the switch isn't next to the question. */
export const DOB_HINT = "Signed-in players see the day and month on your profile, never the year.";

/** "May 4, Taurus. Never the year." */
export function birthdayDetail(dob: string): string {
  const b = birthdayOf(dob);
  return b ? `${birthdayText(b)}, ${b.sign}. Never the year.` : "The day and month, never the year.";
}
