import type { ReactNode } from "react";
import type { IconName } from "../../shared/icons";
import { cls } from "./ui";

// Our own icons, in place of emojis: one line weight, one meaning each, and
// they take the color and size of the text they sit in. Add a new one to
// src/shared/icons.ts and draw it here on a 24 x 24 grid.
const SHAPES: Record<IconName, ReactNode> = {
  alert: <path d="M12 3.5L22 20.5H2zM12 10v4.5M12 17.5h.01" />,
  americano: (
    <>
      <path d="M3 7h3c5 0 7 10 12 10h3M3 17h3c2 0 3.5-1.6 4.8-3.5M13.2 10.5C14.5 8.6 16 7 18 7h3" />
      <path d="M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" />
    </>
  ),
  back: <path d="M15 5l-7 7 7 7" />,
  ball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M4 8c5 .5 8 4 8 12.5M14 3.3c.5 4 3 6 6.8 6" />
    </>
  ),
  beginner: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="1" />
      <path d="M12 3v18" />
      <path d="M5 12l1.5 1.5L9 10.5" />
    </>
  ),
  cake: <path d="M4 20.5v-8h16v8zM4 16c2.7 2 5.3-2 8 0s5.3-2 8 0M12 12.5V8.5M12 5.5v-2" />,
  check: <path d="M4.5 12.5l5 5 10-11" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  coach: (
    <>
      <circle cx="9" cy="14" r="6" />
      <path d="M9 8h12v4h-6.2" />
      <circle cx="9" cy="14" r="1.5" />
      <path d="M9 3v2" />
    </>
  ),
  court: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="1" />
      <path d="M12 3v18M6.5 5v14M17.5 5v14M6.5 12h11" />
    </>
  ),
  down: <path d="M6 9l6 6 6-6" />,
  download: <path d="M12 3v13M7.5 11.5L12 16l4.5-4.5M4 20.5h16" />,
  drop: (
    <>
      <path d="M3 9h18" strokeDasharray="3 3" />
      <path d="M12 12v8M8.5 16.5L12 20l3.5-3.5M12 3v3" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z" />
      <path d="M13.5 7l3.5 3.5" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c5 5.5 5 12.5 0 18M12 3c-5 5.5-5 12.5 0 18" />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5.5M12 7.5h.01" />
    </>
  ),
  level1: (
    <>
      <path d="M4 20v-4" />
      <path d="M9.3 20v-8M14.6 20V8M20 20V4" opacity=".25" />
    </>
  ),
  level2: (
    <>
      <path d="M4 20v-4M9.3 20v-8" />
      <path d="M14.6 20V8M20 20V4" opacity=".25" />
    </>
  ),
  level3: (
    <>
      <path d="M4 20v-4M9.3 20v-8M14.6 20V8" />
      <path d="M20 20V4" opacity=".25" />
    </>
  ),
  level4: <path d="M4 20v-4M9.3 20v-8M14.6 20V8M20 20V4" />,
  levels: <path d="M4 20v-4M9.3 20v-8M14.6 20V8M20 20V4" />,
  man: (
    <>
      <circle cx="10" cy="14" r="6" />
      <path d="M14.3 9.7L20.5 3.5M15 3.5h5.5V9" />
    </>
  ),
  members: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c0-4 2.5-6 6.5-6s6.5 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2.3.8 3.5 2.6 3.5 5.5" />
    </>
  ),
  mexicano: <path d="M7 3v18M17 3v18M7 7h10M7 12h10M7 17h10" />,
  pairs: (
    <>
      <circle cx="9" cy="12" r="6" />
      <circle cx="15" cy="12" r="6" />
    </>
  ),
  phone: <path d="M5 3.5h4l1.8 5-2.5 1.7a12 12 0 0 0 5.5 5.5l1.7-2.5 5 1.8v4c0 .8-.7 1.5-1.5 1.5C10.5 20.5 3.5 13.5 3.5 5c0-.8.7-1.5 1.5-1.5z" />,
  pin: (
    <>
      <path d="M12 21c5-5.5 7-8.8 7-12a7 7 0 0 0-14 0c0 3.2 2 6.5 7 12z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  play: <path d="M7 4.5L19 12 7 19.5z" />,
  print: (
    <>
      <path d="M7 9V3h10v6M7 17H4v-8h16v8h-3" />
      <rect x="7" y="14" width="10" height="7" />
    </>
  ),
  rules: <path d="M5 3h11l3 3v15H5zM9 9h6M9 13h6M9 17h3" />,
  score: (
    <>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M12 5v14M7.5 9.5v5M15 9.5h3v2.5h-3v2.5h3" />
    </>
  ),
  settings: (
    <>
      <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
      <circle cx="16" cy="7" r="2.8" />
      <circle cx="8" cy="17" r="2.8" />
    </>
  ),
  shuffle: <path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5" />,
  skip: <path d="M5 5l9.5 7L5 19zM19 5v14" />,
  swap: <path d="M4 8h15M15.5 4.5L19 8l-3.5 3.5M20 16H5M8.5 12.5L5 16l3.5 3.5" />,
  target: (
    <>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="12" r="5" />
      <path d="M12 12h.01" strokeWidth="3" />
    </>
  ),
  teams: (
    <>
      <circle cx="8" cy="8" r="3.5" />
      <circle cx="16" cy="8" r="3.5" />
      <path d="M2.5 20c0-4 2-6 5.5-6 1.6 0 3 .5 4 1.4 1-.9 2.4-1.4 4-1.4 3.5 0 5.5 2 5.5 6" />
    </>
  ),
  trash: <path d="M4 6.5h16M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14M10 11v5.5M14 11v5.5" />,
  trophy: <path d="M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4c0 3 1 5 3.5 5M17 6h3c0 3-1 5-3.5 5M12 14v4M8 20.5h8" />,
  undo: (
    <>
      <path d="M8.5 4.5L4 9l4.5 4.5" />
      <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
    </>
  ),
  up: <path d="M6 15l6-6 6 6" />,
  woman: (
    <>
      <circle cx="12" cy="8.5" r="5.5" />
      <path d="M12 14v8M8.5 18.5h7" />
    </>
  ),
  x: <path d="M6 6l12 12M18 6L6 18" />,
};

/** Decoration beside words, so screen readers skip it. Where the icon stands alone, pass a label or name the button. */
export function Icon({ name, className, label }: { name: IconName; className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cls("inline-block size-[1.2em] shrink-0 align-[-0.22em]", className)}
      {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}
    >
      {SHAPES[name]}
    </svg>
  );
}

const MEDALS = ["bg-lime text-navy", "bg-line-strong text-navy", "bg-amber-soft text-amber-dark"];

/** First, second or third place. */
export function Medal({ place }: { place: 1 | 2 | 3 }) {
  return (
    <span className={cls("inline-flex size-[1.5em] shrink-0 items-center justify-center rounded-full text-[0.85em] font-black leading-none", MEDALS[place - 1])}>
      {place}
    </span>
  );
}
