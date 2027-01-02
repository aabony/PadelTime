import { useState } from "react";
import { squeezeIn, standbyWindow } from "../../shared/crowd";
import type { CrowdFace, StandbyRow } from "../../shared/crowd";
import { Icon } from "./Icon";
import { Avatar, Card, cls } from "./ui";

const COLORS = ["bg-navy text-white", "bg-lime text-navy", "bg-royal text-white", "bg-[#ff5d8f] text-navy", "bg-[#1fb6a6] text-navy", "bg-[#ffcc4d] text-navy"];

/** Everyone on the night squeezed together like a group picture. Tapping it opens the full list. */
export function WhosPlaying({ crowd, onOpen }: { crowd: CrowdFace[]; onOpen: () => void }) {
  const { bubbles, height } = squeezeIn(crowd.length);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Who's playing: ${crowd.length} ${crowd.length === 1 ? "player" : "players"}. See the list`}
      className="block w-full rounded-3xl border border-line bg-white p-5 text-left shadow-sm transition-colors hover:border-line-strong"
    >
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-xl font-black tracking-tight text-navy">Who's playing</span>
        <span className="font-bold text-royal">
          {crowd.length} in <Icon name="down" className="-rotate-90" />
        </span>
      </span>
      <span className="@container mt-4 block">
        <span className="relative block" style={{ height: `${height}cqw` }}>
          {crowd.map((f, i) => {
            const b = bubbles[i];
            return (
              <span
                key={i}
                className="absolute"
                // Lower ones stand in front, like the front row of a picture.
                style={{ left: `${b.x - b.size / 2}cqw`, top: `${b.y - b.size / 2}cqw`, width: `${b.size}cqw`, height: `${b.size}cqw`, fontSize: `${b.size * 0.34}cqw`, zIndex: Math.round(b.y * 10) }}
              >
                <span className="bobble block size-full" style={{ animationDelay: `${-(i % 7) * 0.6}s`, rotate: `${b.tilt}deg` }}>
                  <Avatar name={f.name} photo={f.photo} size="fill" className={cls("ring-2 ring-white", COLORS[i % COLORS.length])} />
                </span>
              </span>
            );
          })}
        </span>
      </span>
    </button>
  );
}

/** Everyone who's in, by name. */
export function PlayersBoard({ crowd, max }: { crowd: CrowdFace[]; max: number }) {
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-black tracking-tight text-navy">Who's playing</h2>
        <span className="tabular font-bold text-royal">
          {crowd.length} of {max}
        </span>
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5" data-testid="players-board">
        {crowd.map((f, i) => (
          <li key={i} className="flex min-w-0 items-center gap-2.5">
            <Avatar name={f.name} photo={f.photo} size="sm" className={COLORS[i % COLORS.length]} />
            <span className="min-w-0 truncate font-bold text-navy">{f.name}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const NOBODY = ["Andrea M.", "Jon B.", "Carolina", "Sam T.", "Michelle", "Leo R.", "Daniela P.", "Max"];

/** Before they've paid: the same board out of focus. Made-up names, always as many, so there's nothing real behind the blur. */
export function HiddenBoard() {
  return (
    <Card>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-black tracking-tight text-navy">Who's playing</h2>
        <span aria-hidden="true" className="select-none font-bold text-royal blur-[6px]">
          10 of 10
        </span>
      </div>
      <p className="mt-1 text-muted">You see everyone once you've paid.</p>
      <ul aria-hidden="true" className="mt-3 grid select-none grid-cols-2 gap-x-3 gap-y-2.5 blur-[6px]" data-testid="hidden-board">
        {NOBODY.map((name, i) => (
          <li key={name} className="flex min-w-0 items-center gap-2.5">
            <span className={cls("size-8 shrink-0 rounded-full", COLORS[i % COLORS.length])} />
            <span className="min-w-0 truncate font-bold text-navy">{name}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** The waitlist like an airline's standby list: numbered, with the player's own row circled. */
export function StandbyList({ rows, note }: { rows: StandbyRow[]; note?: string }) {
  const [all, setAll] = useState(false);
  const mine = rows.findIndex((r) => r.me);
  const shown = all ? rows.map((_, row) => ({ row })) : standbyWindow(rows.length, mine);
  return (
    <Card>
      <h2 className="text-xl font-black tracking-tight text-navy">Standby list</h2>
      <ol className="mt-2">
        {shown.map((s, i) =>
          "hidden" in s ? (
            <li key={`h${i}`}>
              <button type="button" className="w-full px-4 py-2 text-left font-bold text-royal" onClick={() => setAll(true)}>
                {s.hidden} more
              </button>
            </li>
          ) : (
            <li key={s.row} aria-current={rows[s.row].me || undefined} className={cls("relative flex items-center gap-4 px-4 py-2.5 text-[17px]", rows[s.row].me ? "font-black text-navy" : "text-help")}>
              <span className="tabular w-6 shrink-0 text-right">{s.row + 1}</span>
              <span className="min-w-0 truncate">{rows[s.row].name}</span>
              {rows[s.row].me && (
                <>
                  <span className="ml-auto text-royal">You</span>
                  {/* Drawn by hand around the row. */}
                  <svg aria-hidden="true" viewBox="0 0 100 40" preserveAspectRatio="none" className="pointer-events-none absolute -inset-x-1 -inset-y-1 h-[calc(100%+0.5rem)] w-[calc(100%+0.5rem)] text-royal">
                    <path
                      d="M58 3C30 1 3 5 2 19c-1 14 24 18 50 18s47-5 46-18C97 7 70 2 38 5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="3"
                      strokeLinecap="round"
                      vectorEffect="non-scaling-stroke"
                    />
                  </svg>
                </>
              )}
            </li>
          ),
        )}
      </ol>
      {note && <p className="mt-3 text-sm text-help">{note}</p>}
    </Card>
  );
}
