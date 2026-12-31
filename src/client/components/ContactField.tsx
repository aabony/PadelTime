import { needsCountry } from "../../shared/contact";
import { bigBoxCls } from "./bigForm";
import { CountryPicker } from "./PhoneField";
import { cls } from "./ui";

/** One box for a phone number or an email. The country shows up once it's clearly a number. */
export function ContactField({
  value,
  onChange,
  country,
  onCountry,
  autoFocus = false,
  readOnly = false,
}: {
  value: string;
  onChange: (typed: string) => void;
  country: string;
  onCountry: (code: string) => void;
  autoFocus?: boolean;
  readOnly?: boolean;
}) {
  const number = needsCountry(value);
  return (
    <div>
      <div className="flex gap-2">
        {number && <CountryPicker big code={country} onChange={onCountry} />}
        <input
          aria-label="Phone number or email"
          type="text"
          // The email keyboard has letters, numbers and the @.
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="Phone number or email"
          className={cls(bigBoxCls, "min-w-0 flex-1")}
          value={value}
          readOnly={readOnly}
          onChange={(e) => onChange(e.target.value)}
          autoFocus={autoFocus}
        />
      </div>
      {number && <span className="mt-1 block text-sm text-help">{country ? "Not the right country? Tap the flag." : "Type the whole number, starting with the country code."}</span>}
    </div>
  );
}
