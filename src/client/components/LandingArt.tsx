import type { ReactNode } from "react";
import { Icon } from "./Icon";
import { PlayerFace } from "./PlayerArt";

// Pictures for the landing page, in the same hand as PlayerArt and GlassCourt:
// flat brand colors inside a navy line.

const LINE = "#0f1d35";

/** A padel net across the whole width of its box. */
export function Net({ className }: { className?: string }) {
  return (
    <svg className={className} width="100%" height="100%" aria-hidden="true">
      <defs>
        <pattern id="mesh" width="14" height="14" patternUnits="userSpaceOnUse">
          <path d="M0 0H14M0 0V14" stroke="#0f1d35" strokeWidth="2.5" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" y="8" fill="#2247e3" />
      <rect width="100%" height="100%" y="8" fill="url(#mesh)" />
      <rect x="-4" y="1.5" width="102%" height="15" fill="#fff" stroke={LINE} strokeWidth="3" />
    </svg>
  );
}

/** A heart cracked down the middle, and the ball that did it. */
export function BrokenHeart({ className }: { className?: string }) {
  const line = { stroke: LINE, strokeWidth: 5, strokeLinejoin: "round", strokeLinecap: "round" } as const;
  return (
    <svg viewBox="-30 -14 316 224" className={className} aria-hidden="true">
      <g transform="translate(-6 0) rotate(-13 109 190)">
        <path d="M112 52C99 25 72 16 48 25 18 36 8 68 21 97c14 33 50 62 88 93l-14-42 24-26-27-31z" fill="#2f5bff" {...line} />
        <path d="M35 78c-3-16 5-29 19-33" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      </g>
      <g transform="translate(6 0) rotate(13 127 190)">
        <path d="M125 54c13-28 41-38 66-28 30 11 39 43 25 72-15 33-51 61-89 92l-13-42 24-26-27-31z" fill="#2f5bff" {...line} />
      </g>
      <path d="M93 6l8 17M127 -8v17M161 6l-8 17" fill="none" {...line} />
      <g transform="translate(127 51)">
        <circle r="25" fill="#fff" {...line} />
        <path d="M-17-17c13 9 13 25 0 34M17-17c-13 9-13 25 0 34" fill="none" {...line} strokeWidth={4} />
      </g>
    </svg>
  );
}

/** "Baruch Hashem" in Hebrew letters, drawn so it looks the same on every phone. */
export function BaruchHashem({ className }: { className?: string }) {
  return (
    <svg viewBox="16 -48 864 168" className={className} role="img" aria-label="ברוך השם" fill="currentColor">
      <path
        transform="translate(502 0)"
        d="M57 117V-17H7V-46H94V117ZM125 75V-17H116V-46H163V75ZM231 75V-3Q231 -10 227 -13Q223 -17 215 -17H181V-46H218Q242 -46 255 -34Q268 -22 268 -1V75ZM286 75V46H340L378 45L392 47V75ZM340 66V-4Q340 -10 337 -14Q333 -17 326 -17H292V-46H329Q352 -46 365 -34Q378 -23 378 -2V66Z"
      />
      <path d="M16 75V-46H122V75ZM53 46H84V-17H53ZM189 -46V42Q197 46 207 48Q216 50 224 50Q238 50 248 46Q259 42 264 34Q270 26 270 13V-46H307V17Q307 33 300 44Q294 56 283 64Q272 72 257 75Q242 79 226 79Q208 79 189 75Q170 71 153 62V-46ZM209 34Q210 30 210 23Q211 16 211 8V-46H248V0Q248 10 245 19Q243 29 239 34ZM404 75V-4Q404 -10 400 -14Q396 -17 390 -17H337V-46H392Q415 -46 428 -34Q441 -23 441 -2V75ZM336 75V33Q336 20 339 14Q342 8 344 7H374Q373 11 373 16Q372 22 372 29V75Z" />
    </svg>
  );
}

export function Scene({ children }: { children: ReactNode }) {
  return (
    <div className="relative grid h-52 place-items-center overflow-hidden rounded-2xl bg-royal-soft px-5" aria-hidden="true">
      {children}
    </div>
  );
}

/** Step 1: the page a night's link opens. */
export function SignUpScene() {
  return (
    <Scene>
      <div className="w-full max-w-[230px] rounded-2xl bg-white p-4">
        <p className="text-lg font-black text-navy">Padel night</p>
        <p className="mt-1.5 flex items-center gap-4 text-sm font-semibold text-help">
          <span className="flex items-center gap-1.5">
            <Icon name="clock" /> Date
          </span>
          <span className="flex items-center gap-1.5">
            <Icon name="pin" /> Place
          </span>
        </p>
        <p className="mt-3 flex items-center justify-center gap-2 rounded-full bg-lime py-2.5 text-sm font-black text-navy">
          <Icon name="check" /> You're in
        </p>
      </div>
    </Scene>
  );
}

/** Step 2: your court, seen from above, on its side. */
export function CourtScene() {
  return (
    <Scene>
      <svg viewBox="0 0 240 124" className="w-full max-w-[270px]">
        <rect x="2" y="2" width="236" height="120" rx="6" fill="#2f5bff" stroke={LINE} strokeWidth="3" />
        <path d="M38 3.5V120.5M202 3.5V120.5M38 62H202" stroke="#fff" strokeWidth="2" />
        <path d="M120 0V124" stroke={LINE} strokeWidth="6" />
        <path d="M120 2V122" stroke="#fff" strokeWidth="2.5" />
      </svg>
      <div className="absolute flex w-full max-w-[210px] flex-wrap justify-between gap-y-1 text-[30px]">
        {(["woman", "man", "man", "woman"] as const).map((g, i) => (
          <span key={i} className="grid w-1/2 place-items-center">
            <span className={`grid size-12 place-items-center rounded-full border-2 border-navy ${i === 0 ? "bg-lime" : "bg-white"}`}>
              <PlayerFace gender={g} className="!size-9 !align-middle" />
            </span>
          </span>
        ))}
      </div>
    </Scene>
  );
}

/** Step 3: two people talking on the side of the court. */
export function MingleScene() {
  return (
    <Scene>
      <div className="flex items-end gap-2 lg:gap-5">
        {(["woman", "man"] as const).map((g) => (
          <div key={g} className="flex flex-col items-center">
            <svg viewBox="0 0 64 46" className={g === "man" ? "mb-1 w-16" : "mb-6 w-16"}>
              <path d="M12 3h40a9 9 0 0 1 9 9v13a9 9 0 0 1-9 9H36l-9 9v-9H12a9 9 0 0 1-9-9V12a9 9 0 0 1 9-9z" fill={g === "man" ? "#d9fb45" : "#fff"} stroke={LINE} strokeWidth="3" strokeLinejoin="round" />
              <path d="M19 18.5h.01M32 18.5h.01M45 18.5h.01" stroke={LINE} strokeWidth="6" strokeLinecap="round" />
            </svg>
            <PlayerFace gender={g} className="!size-24 md:!size-20 lg:!size-24" />
          </div>
        ))}
      </div>
    </Scene>
  );
}
