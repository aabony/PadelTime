import { useState } from "react";
import { Link } from "react-router-dom";
import { NO_PRICES, STANDARD_PRICES, dollars, parseDollars } from "../../shared/payments";
import type { NightPrices } from "../../shared/payments";
import { PAY_REMIND_DAYS, remindDaysLabel } from "../../shared/reminders";
import { cls } from "./ui";

/** A dollar amount: the text is free while typing; `onChange` gets cents, or null while it isn't a price. */
export function MoneyInput({ cents, onChange, label, className }: { cents: number | null; onChange: (cents: number | null) => void; label: string; className?: string }) {
  const [draft, setDraft] = useState(cents == null ? "" : dollars(cents));
  const bad = draft.trim() !== "" && parseDollars(draft) == null;
  return (
    <span className={cls("flex items-center rounded-2xl border bg-white px-3 focus-within:ring-4", bad ? "border-rose-dark focus-within:ring-rose-dark/15" : "border-line-strong focus-within:border-royal focus-within:ring-royal/15", className)}>
      <span className="font-bold text-muted" aria-hidden>
        $
      </span>
      <input
        aria-label={label}
        aria-invalid={bad}
        inputMode="decimal"
        value={draft}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          onChange(parseDollars(e.target.value));
        }}
        className="tabular w-full min-w-0 bg-transparent py-2.5 text-right text-lg font-black text-navy outline-none"
      />
    </span>
  );
}

/** How long before the game the automatic payment reminder goes out. */
export function RemindDays({ value, onChange, disabled }: { value: number; onChange: (days: number) => void; disabled?: boolean }) {
  return (
    <select aria-label="Payment reminder" disabled={disabled} className="h-11 shrink-0 rounded-2xl border border-line-strong bg-white px-3 text-sm font-bold text-navy disabled:opacity-50" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {PAY_REMIND_DAYS.map((d) => (
        <option key={d} value={d}>
          {remindDaysLabel(d)}
        </option>
      ))}
    </select>
  );
}

/** The problem with these prices, if any. A base price of 0 means "charging, but no price typed yet". */
export const priceProblem = (p: NightPrices): string | null =>
  p.priceCents === 0 || (p.priceCents != null && p.priceWomenCents == null) ? "Enter a price for men and for women, or turn on “Free game”" : null;

/** Tucked in with the night's finer settings: what men and women pay, or a free game. */
export function PriceFields({ value, onChange, remindDays, onRemindDays }: { value: NightPrices; onChange: (v: NightPrices) => void; remindDays: number; onRemindDays: (days: number) => void }) {
  const free = value.priceCents == null;
  return (
    <div className="rounded-2xl border border-line px-3.5 py-1">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
        <span className="text-sm font-bold text-navy">Free game</span>
        <input type="checkbox" className="size-5 accent-royal" checked={free} onChange={(e) => onChange(e.target.checked ? NO_PRICES : STANDARD_PRICES)} />
      </label>
      {!free && (
        <div className="divide-y divide-line border-t border-line">
          {(
            [
              ["Men pay", value.priceCents || null, (cents: number | null) => onChange({ ...value, priceCents: cents ?? 0 })],
              ["Women pay", value.priceWomenCents, (cents: number | null) => onChange({ ...value, priceWomenCents: cents })],
            ] as const
          ).map(([label, cents, set]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-2.5">
              <span className="text-sm font-bold text-navy">{label}</span>
              <MoneyInput label={label} className="w-28 shrink-0" cents={cents} onChange={set} />
            </div>
          ))}
          <div className="flex items-center justify-between gap-3 py-2.5">
            <span className="min-w-0">
              <span className="block text-sm font-bold text-navy">Payment reminder</span>
              <span className="block text-xs text-muted">To whoever hasn't paid by then</span>
            </span>
            <RemindDays value={remindDays} onChange={onRemindDays} />
          </div>
          <p className="py-2.5 text-xs text-muted">
            <Link to="/app/payout" target="_blank" className="font-bold text-royal">
              Payment Settings
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
