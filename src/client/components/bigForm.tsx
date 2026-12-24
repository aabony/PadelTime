import type { InputHTMLAttributes, ReactNode } from "react";
import { cls } from "./ui";

// The form a player fills in on their phone: large white boxes, labels and
// help text that are easy to read. The organizer's denser forms use the
// smaller Field and Input in ui.tsx.

export const bigBoxCls =
  "h-[52px] rounded-2xl border border-line-strong bg-white px-4 text-[17px] text-ink outline-none placeholder:text-faint focus:border-royal focus:ring-4 focus:ring-royal/15";

export function BigInput({ className, readOnly, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input readOnly={readOnly} className={cls(bigBoxCls, "w-full min-w-0 appearance-none", readOnly && "bg-line/50!", className)} {...rest} />;
}

const labelCls = "mb-1.5 block text-[15px] font-bold text-navy";

export function Help({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cls("block text-sm text-help", className)}>{children}</span>;
}

export function BigField({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block min-w-0">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <Help className="mt-1.5">{hint}</Help>}
    </label>
  );
}

/** Field look for a set of buttons (a `<label>` may only wrap one control). */
export function BigFieldGroup({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <div>
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <Help className="mt-1.5">{hint}</Help>}
    </div>
  );
}
