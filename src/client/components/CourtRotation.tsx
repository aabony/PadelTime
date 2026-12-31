import { useEffect, useRef, useState } from "react";
import { cls } from "./ui";

// The idea of a night in one picture: a court from above, and who you share it
// with in games 1, 2 and 3. You are the lime dot; everyone you've met lines up
// underneath. It plays once when it comes into view, then the buttons drive it.

const YOU: [number, number][] = [[58, 306], [140, 116], [142, 288]];
const OTHERS: [number, number][][] = [
  [[142, 284], [60, 96], [140, 124]],
  [[58, 90], [60, 288], [142, 310]],
  [[58, 312], [60, 118], [142, 92]],
];

export function CourtRotation({ className }: { className?: string }) {
  const [game, setGame] = useState(0);
  const box = useRef<HTMLElement>(null);
  const timers = useRef<number[]>([]);
  const stop = () => timers.current.splice(0).forEach(clearTimeout);

  useEffect(() => {
    if (!box.current || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGame(2);
      return;
    }
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        seen.disconnect();
        timers.current = [1, 2].map((g) => window.setTimeout(() => setGame(g), g * 1500));
      },
      { threshold: 0.6 },
    );
    seen.observe(box.current);
    return () => {
      seen.disconnect();
      stop();
    };
  }, []);

  return (
    <figure ref={box} className={className}>
      <div className="flex gap-2" role="group" aria-label="Show who you play with in each game">
        {[0, 1, 2].map((g) => (
          <button
            key={g}
            type="button"
            aria-pressed={game === g}
            onClick={() => {
              stop();
              setGame(g);
            }}
            className={cls(
              "min-h-11 flex-1 rounded-full text-[15px] font-bold transition-colors",
              game === g ? "bg-navy text-white" : "bg-royal-soft-2 text-navy hover:bg-line-strong",
            )}
          >
            Game {g + 1}
          </button>
        ))}
      </div>

      <svg viewBox="0 0 200 400" className="mt-4 block w-full" aria-hidden="true">
        <rect x="2" y="2" width="196" height="396" rx="7" fill="#2f5bff" stroke="#0f1d35" strokeWidth="4" />
        <path d="M4 61H196M4 339H196M100 61V339" stroke="#fff" strokeWidth="2.5" />
        <path d="M-2 200H202" stroke="#0f1d35" strokeWidth="9" />
        <path d="M2 200H198" stroke="#fff" strokeWidth="4" />
        {OTHERS.map((spots, g) =>
          spots.map(([x, y], i) => (
            <g
              key={`${g}${i}`}
              className="transition-[opacity,transform] duration-500"
              style={{ opacity: game === g ? 1 : 0, transform: `translate(${x}px, ${y}px) scale(${game === g ? 1 : 0.5})` }}
            >
              <circle r="21" fill="#fff" stroke="#0f1d35" strokeWidth="3" />
              <text y="7" textAnchor="middle" fontSize="20" fontWeight="900" fill="#0f1d35">
                {g * 3 + i + 1}
              </text>
            </g>
          )),
        )}
        <g className="transition-transform duration-700" style={{ transform: `translate(${YOU[game]![0]}px, ${YOU[game]![1]}px)` }}>
          <circle r="26" fill="#d9fb45" stroke="#0f1d35" strokeWidth="3" />
          <text y="6" textAnchor="middle" fontSize="18" fontWeight="900" fill="#0f1d35">
            You
          </text>
        </g>
      </svg>

      <div className="mt-4 flex justify-between" aria-hidden="true">
        {Array.from({ length: 9 }, (_, i) => (
          <span
            key={i}
            className={cls(
              "grid size-[9.5%] aspect-square place-items-center rounded-full border-2 text-xs font-black transition-colors duration-500",
              i < (game + 1) * 3 ? "border-navy bg-white text-navy" : "border-line-strong text-transparent",
            )}
          >
            {i + 1}
          </span>
        ))}
      </div>
      <figcaption className="mt-3 text-balance text-center font-semibold text-navy">Three games in, you've met up to nine people.</figcaption>
    </figure>
  );
}
