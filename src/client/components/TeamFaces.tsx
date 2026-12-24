import { Avatar, cls } from "./ui";

const COLORS = ["bg-navy text-white", "bg-lime text-navy", "bg-royal text-white", "bg-[#ff5d8f] text-navy", "bg-[#1fb6a6] text-navy", "bg-[#ffcc4d] text-navy"];
/** The same person gets the same colour on every screen. */
const colorOf = (name: string) => [...name].reduce((n, ch) => n + ch.charCodeAt(0), 0) % COLORS.length;

const SIZES = { sm: "size-8 text-[11px]", md: "size-11 text-sm", lg: "size-20 text-2xl" } as const;
type Size = keyof typeof SIZES;

export interface FaceOf {
  name: string;
  photo?: string | null;
}

export function Face({ who, size = "md", not }: { who: FaceOf; size?: Size; /** The colour next to it, so two partners never match. */ not?: number }) {
  const color = colorOf(who.name);
  return (
    <span className={cls("inline-block shrink-0 rounded-full", SIZES[size])}>
      <Avatar name={who.name} photo={who.photo} size="fill" className={COLORS[color === not ? (color + 1) % COLORS.length : color]} />
    </span>
  );
}

/** Two partners side by side; an empty ring while the second place is open. */
export function Duo({ a, b, size = "md" }: { a: FaceOf; b?: FaceOf | null; size?: Size }) {
  return (
    <span className="flex shrink-0">
      <span className="rounded-full ring-2 ring-white">
        <Face who={a} size={size} />
      </span>
      <span className={cls(size === "sm" ? "-ml-1.5" : "-ml-3", "rounded-full ring-2 ring-white")}>
        {b ? (
          <Face who={b} size={size} not={colorOf(a.name)} />
        ) : (
          <span aria-hidden className={cls("inline-flex items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-white font-black text-muted", SIZES[size])}>
            ?
          </span>
        )}
      </span>
    </span>
  );
}
