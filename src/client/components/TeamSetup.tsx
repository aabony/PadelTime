import { finalsRounds, gamesEach, ladderRounds } from "../../shared/teamNight";
import type { TeamFinals } from "../../shared/teamNight";
import { estimateRounds } from "../../shared/timing";
import { Icon } from "./Icon";
import { cls } from "./ui";

const CHOICES: [TeamFinals, string][] = [
  [0, "Off"],
  [2, "Top 2"],
  [4, "Top 4"],
];

/** Team nights: how many teams play on after the last round for everyone. */
export function FinalsPicker({ value, onChange, disabled = false }: { value: TeamFinals; onChange: (v: TeamFinals) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-line p-3.5" role="group" aria-label="Finals">
      <b className="text-navy">
        <Icon name="trophy" className="text-royal" /> Finals
      </b>
      <span className="flex rounded-full bg-canvas p-1 text-sm font-bold">
        {CHOICES.map(([v, label]) => (
          <button
            key={v}
            type="button"
            aria-pressed={v === value}
            disabled={disabled}
            onClick={() => onChange(v)}
            className={cls("min-h-9 whitespace-nowrap rounded-full px-3 disabled:opacity-60", v === value ? "bg-royal text-white" : "text-muted")}
          >
            {label}
          </button>
        ))}
      </span>
    </div>
  );
}

/** What this team night comes to, in two lines. */
export function TeamSummary(s: { players: number; courts: number; durationMin: number | null; points: number; finals: TeamFinals }) {
  const teams = Math.floor(s.players / 2);
  const o = { teamFinals: s.finals, durationMin: s.durationMin, pointsPerMatch: s.points };
  const all = estimateRounds(s.durationMin, s.points);
  const ladder = ladderRounds(o);
  const each = gamesEach({ ...o, maxPlayers: s.players, courts: s.courts });
  const last = finalsRounds(s.finals);
  if (teams < 2) return <p className="rounded-2xl bg-amber-soft px-4 py-3 font-bold text-[#6b3f00]">A team night needs at least 4 players.</p>;
  if (s.finals > teams) return <p className="rounded-2xl bg-amber-soft px-4 py-3 font-bold text-[#6b3f00]">Top {s.finals} finals need at least {s.finals * 2} players.</p>;
  return (
    <div className="rounded-2xl bg-navy p-4 text-white" data-testid="team-summary">
      <p className="text-lg font-black">
        {teams} teams{each && `, ${each} ${each === "1" ? "game" : "games"} each`}
        {s.finals > 0 && ", then finals"}
      </p>
      <p className="mt-1 text-sm text-white/80">
        {all == null
          ? "Set the court time to see how many games fit."
          : `${s.finals > 0 ? (ladder ?? 0) + last : all} rounds of ${s.points}-point games${
              s.finals === 4 ? `: ${ladder} for everyone, then the semifinals and the final.` : s.finals === 2 ? `: ${ladder} for everyone, then the final.` : "."
            }`}
      </p>
    </div>
  );
}
