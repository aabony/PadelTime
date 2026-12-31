import { useState } from "react";
import { COUNTRIES, DEFAULT_COUNTRY_CODE, joinPhone, splitPhone } from "../../shared/phone";
import { bigBoxCls } from "./bigForm";
import { Icon } from "./Icon";
import { cls } from "./ui";

const boxCls =
  "rounded-2xl border border-line-strong bg-white px-3.5 py-2.5 text-sm text-ink outline-none focus:border-royal focus:ring-4 focus:ring-royal/15";

/**
 * A phone number as a country code plus the number. It starts on the USA (+1),
 * where most players are, so they just type their 10 digits. `value` and
 * `onChange` speak the stored form ("+15129923681").
 *
 * Pasting or typing a full international number ("+34 600 123 456") into the
 * number box moves the country code over by itself. "Other" is for a country
 * that isn't listed: type the number with its code.
 */
export function PhoneField({
  value,
  onChange,
  required = false,
  autoComplete,
  big = false,
  autoFocus = false,
}: {
  value: string;
  onChange: (stored: string) => void;
  required?: boolean;
  autoComplete?: string;
  /** The profile form's larger boxes. */
  big?: boolean;
  autoFocus?: boolean;
}) {
  const start = splitPhone(value);
  // No number yet: the default country. A stored number keeps its own code ("" = one we don't list).
  const [code, setCode] = useState(value ? start.code : DEFAULT_COUNTRY_CODE);
  const [text, setText] = useState(value && !start.code ? `+${start.national}` : start.national);

  const emit = (nextCode: string, nextText: string) => onChange(joinPhone(nextCode, nextText));
  const typed = (v: string) => {
    if (v.trim().startsWith("+")) {
      // A full international number: let it choose the country.
      const split = splitPhone(v);
      if (split.code) {
        setCode(split.code);
        setText(split.national);
        emit(split.code, split.national);
        return;
      }
      setCode("");
      setText(v);
      emit("", v);
      return;
    }
    setText(v);
    emit(code, v);
  };
  const us = code === DEFAULT_COUNTRY_CODE;
  return (
    <div>
      <div className="flex gap-2">
        <CountryPicker
          big={big}
          code={code}
          onChange={(picked) => {
            setCode(picked);
            emit(picked, text);
          }}
        />
        <input
          aria-label="Phone"
          type="tel"
          inputMode="tel"
          className={cls(big ? bigBoxCls : boxCls, "min-w-0 flex-1")}
          value={text}
          onChange={(e) => typed(e.target.value)}
          placeholder={us ? "512 555 0123" : code ? "Phone number" : "+ country code and number"}
          autoComplete={autoComplete}
          required={required}
          autoFocus={autoFocus}
        />
      </div>
      <span className={cls("mt-1 block", big ? "text-sm text-help" : "text-xs text-help")}>
        {us ? "10 digits, area code first. Not in the USA? Change the country." : code ? "Your number without the country code." : "Type the whole number, starting with + and the country code."}
      </span>
    </div>
  );
}

/** Closed, the box shows just the flag and code (the browser would cut "+1 USA" short); the list has the country names. */
export function CountryPicker({ code, onChange, big = false }: { code: string; onChange: (code: string) => void; big?: boolean }) {
  return (
    <div className="relative shrink-0">
      <select
        aria-label="Country code"
        className={cls(big ? bigBoxCls : boxCls, "w-[6.5rem] appearance-none px-3! font-semibold text-transparent! [&>option]:text-ink")}
        value={code}
        onChange={(e) => onChange(e.target.value)}
      >
        {COUNTRIES.map((c) => (
          <option key={c.code} value={c.code}>
            {c.flag} +{c.code} {c.name}
          </option>
        ))}
        <option value="">Other</option>
      </select>
      <span
        aria-hidden="true"
        className={cls(
          "pointer-events-none absolute inset-x-3 inset-y-0 flex items-center justify-between whitespace-nowrap font-semibold text-ink",
          big ? "text-[17px]" : "text-sm",
        )}
      >
        {code ? (
            `${COUNTRIES.find((c) => c.code === code)?.flag ?? ""} +${code}`
          ) : (
            <span>
              <Icon name="globe" /> Other
            </span>
          )}
        <svg viewBox="0 0 12 8" className="ml-1 w-2.5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M1 1.5 6 6.5 11 1.5" />
        </svg>
      </span>
    </div>
  );
}
