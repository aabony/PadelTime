/** A padel court as you see it from the stands: blue floor, glass box, net and a ball. Decorative; it takes the text's height. */
export function GlassCourt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 40" className={className ?? "inline-block h-[1.25em] w-auto align-[-0.25em]"} aria-hidden="true" strokeLinejoin="round" strokeLinecap="round">
      {/* Floor and its lines */}
      <path d="M4 27l20 10 20-10-20-10z" fill="#2f5bff" stroke="#0f1d35" strokeWidth="1.5" />
      <path d="M9 24.5l20 10M19 19.5l20 10M19 29.5l10-5" fill="none" stroke="#fff" strokeWidth="1.1" />
      {/* Back glass */}
      <path d="M4 27V13L24 3v14zM24 17V3l20 10v14z" fill="#bcd3ff" fillOpacity=".55" stroke="#0f1d35" strokeWidth="1.5" />
      <path d="M14 22V8M34 22V8" stroke="#0f1d35" strokeWidth="1" />
      <path d="M7 18l4-5M37 13l4 5" stroke="#fff" strokeWidth="1.6" />
      {/* Net */}
      <path d="M14 32v-5.5l20-10V22z" fill="#fff" fillOpacity=".85" stroke="#0f1d35" strokeWidth="1.2" />
      <circle cx="29" cy="11.5" r="3.2" fill="#d9fb45" stroke="#0f1d35" strokeWidth="1.2" />
      {/* Front glass, almost clear */}
      <path d="M4 27V13l20 10v14zM24 37V23l20-10v14z" fill="#dfe9ff" fillOpacity=".18" stroke="#0f1d35" strokeOpacity=".45" strokeWidth="1" />
    </svg>
  );
}
