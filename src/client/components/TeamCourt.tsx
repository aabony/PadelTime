import type { ReactNode } from "react";
import { courtLabel } from "../../shared/courts";
import type { CourtView } from "../../shared/courtBoard";
import type { MatchRow, RoundRow, SessionDetail } from "../../shared/types";
import { GlassCourt } from "./GlassCourt";
import { SwitchSmall, TEAM_BAND } from "./SwitchPlayers";
import { shortNames } from "./TeamFinals";
import { Button, cls } from "./ui";

/**
 * One court of a team night, small enough that three fit on the organizer's
 * phone: who's on, the score button, and who's next. The same switch button on
 * both games.
 */
export function TeamCourt({
  d,
  c,
  isOrganizer,
  onScore,
  onSwap,
}: {
  d: SessionDetail;
  c: CourtView;
  isOrganizer: boolean;
  onScore: (m: MatchRow) => void;
  onSwap: (m: MatchRow, round: RoundRow) => void;
}) {
  const { state, game, round, next, nextRound, last } = c;
  const name = shortNames(d);
  const court = `Court ${courtLabel(d.courtLabels, c.court)}`;
  const team = (ids: string[]) => ids.map(name).join(" + ");
  const shown = game ?? last;
  const canSwap = (m: MatchRow) => isOrganizer && m.scoreA == null && m.status === "pending";
  const waiting = c.waitingFor.map((w) => name(w.id));
  const where = [...new Set(c.waitingFor.map((w) => `Court ${courtLabel(d.courtLabels, w.court)}`))].join(" and ");
  // One line above the teams, only when there's something to do or know.
  const note: ReactNode =
    state === "go" ? (
      <p className="bg-go-dark px-3 py-1.5 font-black text-white" data-testid="go-now">
        Go now
      </p>
    ) : state === "hold" ? (
      <p className="bg-[#8a5200] px-3 py-1.5 font-bold text-white" data-testid="hold">
        <b className="font-black">Hold.</b> {waiting.join(" and ")} {waiting.length === 1 ? "is" : "are"} still on {where}
      </p>
    ) : null;
  return (
    <section
      className={cls("overflow-hidden rounded-2xl border bg-white", state === "go" ? "border-2 border-go-dark" : state === "hold" ? "border-2 border-[#8a5200]" : "border-line")}
      data-testid="court"
      data-court={courtLabel(d.courtLabels, c.court)}
      data-state={state}
    >
      {note}
      <div className="p-3">
        <div className="flex items-center gap-3">
          <div className="w-14 shrink-0 text-center">
            <GlassCourt className="mx-auto h-9 w-auto" />
            <h3 className="text-xs font-black uppercase text-royal">{court}</h3>
          </div>
          {shown && (
            <div className="min-w-0 flex-1 space-y-1 text-[17px] font-extrabold leading-snug text-navy">
              {[shown.a, shown.b].map((side, t) => (
                <p key={t} className={cls("flex justify-between gap-2 border-l-4 pl-2", TEAM_BAND[t])}>
                  <span className="min-w-0">{team(side)}</span>
                  {shown.scoreA != null && <span className="tabular">{t === 0 ? shown.scoreA : shown.scoreB}</span>}
                </p>
              ))}
            </div>
          )}
          {isOrganizer && shown && (
            <div className="flex shrink-0 flex-col items-stretch gap-1.5">
              {state !== "hold" && (
                <Button variant={shown.scoreA == null ? "primary" : "subtle"} aria-label={`${shown.scoreA == null ? "Enter" : "Edit"} score, ${court}`} onClick={() => onScore(shown)}>
                  {shown.scoreA == null ? "Score" : "Edit"}
                </Button>
              )}
              {game && round && canSwap(game) && <SwitchSmall label={`Switch players, ${court}`} onClick={() => onSwap(game, round)} />}
            </div>
          )}
        </div>
        {next && nextRound ? (
          <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-navy py-1.5 pl-3 pr-1.5 text-white" data-testid="up-next">
            <p className="min-w-0 flex-1 text-[14px] font-bold leading-snug">
              <span className="mr-1.5 text-[11px] font-black uppercase tracking-wider text-lime">Next</span>
              {team(next.a)} <span className="text-white/70">vs</span> {team(next.b)}
            </p>
            {canSwap(next) && <SwitchSmall dark label={`Switch players, next game, ${court}`} onClick={() => onSwap(next, nextRound)} />}
          </div>
        ) : null}
        {state !== "live" && state !== "final" && last && last !== shown && last.scoreA != null && isOrganizer && (
          <button type="button" className="mt-1.5 min-h-10 px-1 text-left text-[13px] font-semibold text-help" aria-label={`Edit last score, ${court}`} onClick={() => onScore(last)}>
            Last game: {team(last.a)} {last.scoreA}, {team(last.b)} {last.scoreB}. <span className="font-extrabold text-royal underline">Edit</span>
          </button>
        )}
      </div>
    </section>
  );
}
