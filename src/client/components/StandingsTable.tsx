import { Fragment } from "react";
import { pointsPerGame } from "../../shared/standings";
import type { StandingRow } from "../../shared/types";
import { PlayerLink } from "./PlayerLink";
import { cls } from "./ui";

export const rankStyle = (i: number) =>
  i === 0
    ? "bg-lime text-navy"
    : i === 1
      ? "bg-line text-navy"
      : i === 2
        ? "bg-amber-soft text-amber-dark"
        : "bg-canvas text-muted";

/** Points per game for display: one decimal, or "–" before a first game. */
export const perGame = (row: { points: number; played: number }) => (row.played > 0 ? pointsPerGame(row).toFixed(1) : "–");

type Person = { id: string; name: string; page?: string | null };

/** Who a row is about: one player, or the two of a team, each opening their own profile. */
export function RowName({ row, players }: { row: StandingRow; players: Person[] }) {
  const people = (row.members ?? [row.playerId]).flatMap((id) => players.find((p) => p.id === id) ?? []);
  if (people.length === 0 || !people.some((p) => p.page)) return <>{row.name}</>;
  return (
    <>
      {people.map((p, i) => (
        <Fragment key={p.id}>
          {i > 0 && " & "}
          <PlayerLink page={p.page}>{p.name}</PlayerLink>
        </Fragment>
      ))}
    </>
  );
}

export function StandingsTable({
  standings,
  highlightId,
  compact = false,
  perGameFirst = false,
  players = [],
}: {
  standings: StandingRow[];
  highlightId?: string | null;
  compact?: boolean;
  /** The table is ranked on points a game (a team night with finals), so that's the bold number. */
  perGameFirst?: boolean;
  /** The night's players: with their profile's address, their name opens it. */
  players?: Person[];
}) {
  if (standings.length === 0) {
    return <p className="py-6 text-center text-sm text-muted">No players yet.</p>;
  }
  // Team rows (fixed teams) carry their members; "you" marks your team.
  const teams = standings.some((r) => r.members);
  const isMe = (row: StandingRow) => !!highlightId && (row.playerId === highlightId || !!row.members?.includes(highlightId));
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="whitespace-nowrap text-left text-xs uppercase tracking-wider text-muted">
            <th className="py-2 pr-2 font-semibold">#</th>
            <th className="py-2 pr-2 font-semibold">{teams ? "Team" : "Player"}</th>
            <th className="py-2 pr-2 text-right font-semibold" title={perGameFirst ? "Total points" : "Total points — the ranking"}>
              Pts
            </th>
            <th className="py-2 pr-2 text-right font-semibold" title={perGameFirst ? "Points per game — the ranking" : "Points per game"}>
              Avg
            </th>
            {!compact && <th className="py-2 pr-2 text-right font-semibold">W-L{""}</th>}
            {!compact && <th className="py-2 pr-2 text-right font-semibold">+/-</th>}
            <th className="py-2 text-right font-semibold">P</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((row, i) => (
            <tr
              key={row.playerId}
              className={cls(
                "border-t border-line",
                isMe(row) && "bg-lime-soft",
                !row.ranked && "text-muted",
              )}
            >
              <td className="py-2 pr-2">
                <span
                  className={cls(
                    "inline-flex size-6 items-center justify-center rounded-full text-xs font-bold",
                    row.ranked ? rankStyle(i) : "bg-canvas text-help",
                  )}
                >
                  {row.ranked ? i + 1 : "–"}
                </span>
              </td>
              <td className={cls("py-2 pr-2 font-semibold", row.ranked ? "text-navy" : "text-muted")}>
                <RowName row={row} players={players} />
                {isMe(row) && <span className="ml-1.5 text-xs font-bold text-royal">you</span>}
                {row.subNote && <span className="block text-[11px] font-medium text-help">{row.subNote}</span>}
                {!row.ranked && row.played > 0 && <span className="block text-[11px] font-medium text-help">too few games to rank</span>}
              </td>
              <td className={cls("tabular py-2 pr-2 text-right", perGameFirst ? "text-muted" : cls("text-base font-black", row.ranked ? "text-navy" : "text-muted"))}>
                {row.points}
              </td>
              <td className={cls("tabular py-2 pr-2 text-right", perGameFirst ? cls("text-base font-black", row.ranked ? "text-navy" : "text-muted") : "text-muted")}>{perGame(row)}</td>
              {!compact && (
                <td className="tabular py-2 pr-2 text-right text-muted">
                  {row.wins}-{row.losses}
                  {row.ties > 0 ? `-${row.ties}` : ""}
                </td>
              )}
              {!compact && (
                <td className={cls("tabular py-2 pr-2 text-right", row.diff > 0 ? "text-mint-dark" : row.diff < 0 ? "text-rose-dark" : "text-faint")}>
                  {row.diff > 0 ? `+${row.diff}` : row.diff}
                </td>
              )}
              <td className="tabular py-2 text-right text-muted">{row.played}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
