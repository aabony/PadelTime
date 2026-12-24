import { useState } from "react";
import { Link } from "react-router-dom";
import { dollars, parseDollars } from "../../shared/payments";
import type { NightPrices } from "../../shared/payments";
import { cls } from "./ui";

/** A dollar amount: the text is free while typing; `onChange` gets cents, or null while it isn't a price. */
export function MoneyInput({ cents, onChange, label, className, autoFocus }: { cents: number | null; onChange: (cents: number | null) => void; label: string; className?: string; autoFocus?: boolean }) {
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
        autoFocus={autoFocus}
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

/** The problem with these prices, if any. A base price of 0 means "charging, but no price typed yet". */
export const priceProblem = (p: NightPrices): string | null =>
  p.priceCents === 0 ? "Enter a price, or turn off “Charge for this night”" : null;

/** "Charge for this night": the price, and the optional women's and newbie prices. */
export function PriceFields({ value, onChange }: { value: NightPrices; onChange: (v: NightPrices) => void }) {
  const on = value.priceCents != null;
  const rows = [
    { key: "priceCents" as const, label: "Price", hint: "What everyone pays" },
    { key: "priceWomenCents" as const, label: "Women's price", hint: "Optional" },
    { key: "priceNewbieCents" as const, label: "Newbie price", hint: "Optional. Goes by level, men and women" },
  ];
  return (
    <div className="rounded-2xl border border-line px-3.5 py-1">
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3">
        <span className="text-sm font-bold text-navy">Charge for this night</span>
        <input
          type="checkbox"
          className="size-5 accent-royal"
          checked={on}
          onChange={(e) => onChange({ priceCents: e.target.checked ? 0 : null, priceWomenCents: null, priceNewbieCents: null })}
        />
      </label>
      {on && (
        <div className="divide-y divide-line border-t border-line">
          {rows.map((r) => (
            <div key={r.key} className="flex items-center justify-between gap-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-sm font-bold text-navy">{r.label}</span>
                <span className="block text-xs text-muted">{r.hint}</span>
              </span>
              <MoneyInput
                label={r.label}
                className="w-28 shrink-0"
                cents={r.key === "priceCents" ? value.priceCents || null : value[r.key]}
                onChange={(cents) => onChange({ ...value, [r.key]: r.key === "priceCents" ? (cents ?? 0) : cents })}
              />
            </div>
          ))}
          <p className="py-2.5 text-xs text-muted">
            Players only see their own price. You can change anyone's from the payments list.{" "}
            <Link to="/app/payout" target="_blank" className="font-bold text-royal">
              How you get paid
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
