import type { Gender } from "../../shared/genders";
import { NEWBIE } from "../../shared/levels";
import { cls } from "./ui";

// Drawings in full color, unlike Icon's single-color lines: a woman and a man
// in white and blue padel kit with a Star of David on the shirt, and a player's
// level as padel balls. Same hand as GlassCourt: flat brand colors inside a navy line.

const LINE = "#0f1d35";
const BLUE = "#2f5bff";
const LIME = "#d9fb45";
const SKIN = { woman: "#f2c29c", man: "#dca377" };
const HAIR = { woman: "#5b3420", man: "#33231c" };

const line = { stroke: LINE, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const named = (label?: string) => (label ? { role: "img", "aria-label": label } : { "aria-hidden": true as const });

/** A Star of David: two outlined triangles. */
function Star({ x, y, r, width }: { x: number; y: number; r: number; width: number }) {
  const w = r * 0.866;
  return (
    <path
      d={`M${x} ${y - r}L${x + w} ${y + r / 2}H${x - w}zM${x} ${y + r}L${x + w} ${y - r / 2}H${x - w}z`}
      fill="none"
      stroke={BLUE}
      strokeWidth={width}
      strokeLinejoin="round"
    />
  );
}

/** An arm: the skin color inside a navy line. */
function Limb({ d, width, skin }: { d: string; width: number; skin: string }) {
  return (
    <>
      <path d={d} fill="none" {...line} strokeWidth={width + 3} />
      <path d={d} fill="none" stroke={skin} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

function Racket() {
  return (
    <g {...line}>
      <path d="M75 62l3-17" strokeWidth="5" />
      <path d="M75.2 61l1.6-9" stroke={BLUE} strokeWidth="2" />
      <path d="M78 45c-9-3-12.5-12-10.5-21S77 9.5 84 11s11 10 9 18.5S86 45.5 78 45z" fill={LIME} strokeWidth="1.8" />
      <path d="M76 22h.01M82 20.5h.01M87.5 23.5h.01M75.5 28.5h.01M81 27.5h.01M86.5 30h.01M78 35h.01M83.5 35.5h.01" strokeWidth="2.6" />
    </g>
  );
}

/** The large drawing: from the hips up, for where there's room. */
export function PlayerFigure({ gender, className, label }: { gender: Gender; className?: string; label?: string }) {
  const skin = SKIN[gender];
  const hair = HAIR[gender];
  return (
    <svg viewBox="8 6 90 108" className={cls("inline-block shrink-0", className)} {...named(label)}>
      {gender === "woman" ? (
        <>
          {/* Ponytail, behind everything */}
          <path d="M36 17C24 14 17 24 19 35c1.5 8-1 13-4 17 8 1 14-3 15-11 .8-7 2-12 7-15z" fill={hair} {...line} strokeWidth="1.8" />
          <Limb d="M31 59C25 68 22 75 21 81c4 4 8 6 13 8" width={6} skin={skin} />
          <Limb d="M55 57c6 5 11.5 12 15 20 2-5 4-10 5-15" width={6} skin={skin} />
          <path d="M39.5 38v9c-.5 2.5-3 3.5-6.5 4.5l2 9h18l2-9c-3.5-1-6-2-6.5-4.5v-9z" fill={skin} {...line} strokeWidth="1.8" />
          {/* Skirt, then the fitted top */}
          <path d="M33 88c-3 8-5 17-6 27h34c-1-10-3-19-6-27z" fill={BLUE} {...line} strokeWidth="1.8" />
          <path d="M37 91l-4 23M44 91v23M51 91l4 23" stroke="#fff" strokeOpacity=".45" strokeWidth="1.2" fill="none" />
          <path d="M34 50c-2 4-4 7-6 10 2 5 5 9 5 14 0 5-1 10-1 15h24c0-5-1-10-1-15 0-5 3-9 5-14-2-3-4-6-6-10-3 5-6 7.5-10 7.5S37 55 34 50z" fill="#fff" {...line} strokeWidth="1.8" />
          <path d="M31.5 65.5c1.8 3 2.6 6 2.5 9 0 4.5-.8 9-.9 13.5M56.5 65.5c-1.8 3-2.6 6-2.5 9 0 4.5.8 9 .9 13.5" fill="none" stroke={BLUE} strokeWidth="2.4" />
          <path d="M34.5 52.5c2.5 4.5 5.7 6.7 9.5 6.7s7-2.2 9.5-6.7" fill="none" stroke={BLUE} strokeWidth="2" />
          <Star x={50} y={67} r={3.6} width={1.2} />
          {/* Head */}
          <path d="M33 25c0-8 5-13 11-13s11 5 11 13c0 9-5.5 18-11 18S33 34 33 25z" fill={skin} {...line} strokeWidth="1.8" />
          <path d="M32.5 27C31 16 36 9.5 44.5 9.5S57.5 16 55.5 27c-1-4.5-3-7.5-6-9.5-4 3.5-9 4.5-14 5-1.5 1-2.5 2.5-3 4.5z" fill={hair} {...line} strokeWidth="1.8" />
          <path d="M33.3 20.5c7-1.5 14.5-1.5 21.8 0" fill="none" stroke={LINE} strokeWidth="6" strokeLinecap="round" />
          <path d="M33.3 20.5c7-1.5 14.5-1.5 21.8 0" fill="none" stroke="#fff" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M37.2 26.8c1-.8 2.4-.9 3.5-.3M47.5 26.5c1.1-.6 2.5-.5 3.5.3" fill="none" stroke={hair} strokeWidth="1.3" strokeLinecap="round" />
          <path d="M37.4 30.3c.9-1.3 2.6-1.3 3.4 0M47.4 30.3c.9-1.3 2.6-1.3 3.4 0" fill="none" {...line} strokeWidth="1.5" />
          <path d="M40.6 35.7c2 1.9 4.8 1.9 6.8 0" fill="none" stroke="#c23b4e" strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : (
        <>
          <Limb d="M62 60c3 6 6 13 8 20 2-6 4-12 5-18" width={7.5} skin={skin} />
          <Limb d="M26 62c-6 8-8 15-8 22 4 4 9 6 14 7" width={8} skin={skin} />
          <path d="M37.5 38v13c0 4 13 4 13 0V38z" fill={skin} {...line} strokeWidth="1.8" />
          <path d="M29 95c-1 6-2 13-2 20h34c0-7-1-14-2-20z" fill={BLUE} {...line} strokeWidth="1.8" />
          <path d="M44 101v14" {...line} strokeWidth="1.6" />
          {/* Polo: broad at the shoulders, narrow at the waist */}
          <path d="M37 48c-6 2.5-13 4-16 8-2.5 3.5-4.5 8-6 12.5l10.5 4.5 3-5c.8 9 .5 19 0 29h31c-.5-10-.8-20 0-29l3 5 9.5-5.5c-1.5-4.5-3-8-5.5-11.5-3-4-9.5-5.5-15.5-8-4 6-10.5 6-14 0z" fill="#fff" {...line} strokeWidth="1.8" />
          <path d="M17 66.3l9.5 4M61.8 70.5l8.7-5" stroke={BLUE} strokeWidth="2.6" fill="none" />
          <path d="M30.7 75c.3 7 .2 14-.1 20.5M57.3 75c-.3 7-.2 14 .1 20.5" stroke={BLUE} strokeWidth="2.4" fill="none" />
          <path d="M37 47.5l-2.5 4.5 6.5 6 3-3.5 3 3.5 6.5-6-2.5-4.5c-2 4-4.5 5.5-7 5.5s-5-1.5-7-5.5z" fill={BLUE} {...line} strokeWidth="1.6" />
          <Star x={51.5} y={67} r={3.8} width={1.3} />
          {/* Head: a square jaw */}
          <path d="M32.5 24c0-8 5-12.5 11.5-12.5S55.5 16 55.5 24c0 6-.8 11-3.5 14.5-2 2.8-4.7 4.5-8 4.5s-6-1.7-8-4.5C33.3 35 32.5 30 32.5 24z" fill={skin} {...line} strokeWidth="1.8" />
          <path d="M32.2 26.5C30 17 32 11 38 9.5c6-3 14-2 17 2 2.5 3.5 2.5 9 .8 15-.6-3-1.3-5-2.3-6.5-6 .5-12 0-17-2-2 2-3.5 4.5-4.3 8.5z" fill={hair} {...line} strokeWidth="1.8" />
          <path d="M36.8 26.3c1.2-.9 2.9-1 4.2-.4M47 25.9c1.3-.6 3-.5 4.2.4" fill="none" stroke={hair} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M39 29.7h.01M49 29.7h.01" {...line} strokeWidth="2.4" />
          <path d="M39.8 35.5c2.5 2.2 6 2.2 8.5-.3" fill="none" {...line} strokeWidth="1.5" />
        </>
      )}
      <Racket />
      {/* The hand around the grip */}
      <circle cx="75" cy="60.5" r={gender === "man" ? 5 : 4} fill={skin} {...line} strokeWidth="1.6" />
    </svg>
  );
}

/** The small one: head and shoulders, few enough lines to read in a player list. */
export function PlayerFace({ gender, className, label }: { gender: Gender; className?: string; label?: string }) {
  const woman = gender === "woman";
  const hair = HAIR[gender];
  return (
    <svg viewBox="0.9 0.4 23.8 23.8" {...line} strokeWidth="1" className={cls("inline-block size-[1.6em] shrink-0 align-[-0.4em]", className)} {...named(label)}>
      {/* Racket: the holes make it padel and not tennis. */}
      <path d="M17.2 21.5l1.6-8" strokeWidth="2" />
      <ellipse cx="19.4" cy="8.2" rx="4.1" ry="5.3" transform="rotate(10 19.4 8.2)" fill={LIME} />
      <path d="M18.3 6.3h.01M20.9 6.7h.01M17.9 9h.01M20.4 9.4h.01" strokeWidth="1.4" />
      {woman && <path d="M3.4 10.2C3.4 5.8 5.8 3.2 9 3.2s5.6 2.6 5.6 7c0 2.9.3 5.2 1.2 7.2H2.2c.9-2 1.2-4.3 1.2-7.2z" fill={hair} />}
      <path d="M1.7 23.5c0-4.2 2.9-6.5 7.3-6.5s7.3 2.3 7.3 6.5z" fill="#fff" />
      <path d="M5.5 17.7L9 21.6l3.5-3.9" fill="none" stroke={BLUE} strokeWidth="1.8" />
      <path d="M7.2 14.5h3.6v2.7c0 1-.8 1.7-1.8 1.7s-1.8-.7-1.8-1.7z" fill={SKIN[gender]} />
      <circle cx="9" cy="10.6" r="4.7" fill={SKIN[gender]} />
      {woman ? (
        <path d="M4.3 10.4C4.5 7 6.4 5 9 5s4.5 2 4.7 5.4c-2.5-.3-4.4-1.4-5.7-3.1-.7 1.5-1.9 2.6-3.7 3.1z" fill={hair} />
      ) : (
        <path d="M4.1 10.6C3.5 6.2 5.5 3.4 9.3 3.4c3.5 0 5.3 2.7 4.6 7.2-.5-1.2-.9-1.9-1.3-2.5-2.2.3-4.7.2-7-.4-.7.8-1.2 1.7-1.5 2.9z" fill={hair} />
      )}
      <path d="M7.2 11.3h.01M10.8 11.3h.01" strokeWidth="1.4" />
      <path d="M7.5 13.1c.8.7 2.2.7 3 0" fill="none" strokeWidth=".9" />
    </svg>
  );
}

/** Which rung a level is, 1 to 4. */
const rung = (level: number) => (level <= NEWBIE ? 1 : Math.min(4, Math.max(1, Math.round(level))));

/** A level as four padel balls, one filled for Newbie up to four for Advanced. Always sits beside the level's name. */
export function LevelBalls({ level, className }: { level: number; className?: string }) {
  const n = rung(level);
  return (
    <svg viewBox="0 0 50 11" aria-hidden="true" className={cls("inline-block h-[0.9em] w-auto shrink-0 align-[-0.08em]", className)}>
      {[0, 1, 2, 3].map((i) => (
        <g key={i} transform={`translate(${i * 13} 0)`}>
          {i < n ? (
            <>
              <circle cx="5.5" cy="5.5" r="4.7" fill={LIME} stroke={LINE} strokeWidth="1.2" />
              <path d="M2.1 2.6c2.6 1.3 2.6 4.5 0 5.8M8.9 2.6c-2.6 1.3-2.6 4.5 0 5.8" fill="none" stroke={LINE} strokeWidth=".9" />
            </>
          ) : (
            <circle cx="5.5" cy="5.5" r="4.7" fill="none" stroke="currentColor" strokeWidth="1.2" opacity=".35" />
          )}
        </g>
      ))}
    </svg>
  );
}
