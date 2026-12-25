import { useState } from "react";
import { courtLabel } from "../../shared/courts";
import { onCourtNow } from "../../shared/swapChoices";
import type { SwapChoice } from "../../shared/swapChoices";
import { subChoices } from "../../shared/teamNight";
import type { MatchRow, RoundRow, SessionDetail } from "../../shared/types";
import { Api } from "../lib/api";
import { Icon } from "./Icon";
import { Avatar, Spinner, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

interface Option {
  key: string;
  /** One player steps in, or another team takes the court. */
  kind: "player" | "team";
  ids: string[];
  note: string;
  /** Has no team of their own, so they can stay for the rest of the night. */
  canStay: boolean;
}

const first = (name: string) => name.split(" ")[0] || name;

/** The switch window on a team night, once the missing player is tapped: who plays with their partner. */
export function TeamSwitch({
  d,
  m,
  round,
  out,
  mate,
  teams,
  bestTeam,
  nameOf,
  run,
  busyKey,
  onClose,
}: {
  d: SessionDetail;
  m: MatchRow;
  round: RoundRow;
  /** The missing player, and the partner who's left. */
  out: string;
  mate: string;
  /** Whole teams who could take the court instead, and the best of them. */
  teams: SwapChoice[];
  bestTeam: SwapChoice | null;
  nameOf: (id: string) => string;
  run: Run;
  busyKey: string | null;
  onClose: () => void;
}) {
  const [picked, setPicked] = useState<string | null>(null);
  // Never played tonight: most likely not coming. After that it's a break, and they're back next round.
  const seen = [...d.rounds, ...d.finalsRounds].some((r) => r.matches.some((x) => x.scoreA != null && [...x.a, ...x.b].includes(out)));
  const [rest, setRest] = useState(!seen);
  const label = (court: number) => `Court ${courtLabel(d.courtLabels, court)}`;
  const missing = first(nameOf(out));
  const partner = first(nameOf(mate));

  const live = onCourtNow(d.rounds, Date.now());
  for (const id of [...m.a, ...m.b]) live.delete(id);
  const can = subChoices({ players: d.players, missing: out, round, rounds: d.rounds, busy: new Set(live.keys()) });
  const player = (id: string, note: string, canStay: boolean): Option => ({ key: id, kind: "player", ids: [id], note, canStay });
  const team = (c: SwapChoice): Option => ({
    key: c.ids.join(),
    kind: "team",
    ids: c.ids,
    note: c.group === "busy" ? `Playing on ${label(c.onCourt!)} now, so this court waits` : c.group === "trade" ? `Trades places, from ${label(c.tradeCourt!)}` : "Free now",
    canStay: false,
  });
  // The finals are drawn: a player can step in, but no other team takes the place.
  const wholeTeams = round.track === "finals" ? [] : teams;
  const options: Option[] = [
    ...can.subs.map((p) => player(p.id, `${p.sub ? "First sub" : "On their own tonight"}${d.rounds.some((r) => r.matches.some((x) => [...x.a, ...x.b].includes(p.id))) ? "" : ", hasn't played yet"}`, true)),
    ...(can.sitting ? [player(can.sitting.id, "Sitting out this round. It doesn't count for them", false)] : []),
    ...(can.waitlist ? [player(can.waitlist.id, "First on the waitlist, not here yet", true)] : []),
    ...(bestTeam ? [team(bestTeam)] : []),
    ...wholeTeams.filter((c) => c !== bestTeam).map(team),
  ].filter((o) => o.kind === "player" || round.track !== "finals");
  const best = options.find((o) => o.key === picked) ?? options[0];
  const others = options.filter((o) => o !== best);
  const names = (ids: string[]) => ids.map(nameOf).join(" + ");
  const busy = busyKey === "swap";
  const stays = !!best?.canStay && rest;
  const go = () =>
    run("swap", async () => {
      if (best.kind === "team") await Api.swapPlayer(d.id, round.id, out, best.ids[0]);
      else await Api.subPlayer(d.id, round.id, out, best.ids[0], stays);
      onClose();
    });

  const row = (o: Option) => (
    <button
      key={o.key}
      type="button"
      disabled={busy}
      onClick={() => setPicked(o.key)}
      className="flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 border-line bg-white px-3.5 py-2 text-left active:border-royal active:bg-royal-soft disabled:opacity-50"
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-extrabold leading-tight text-navy">{names(o.ids)}</span>
        <span className="mt-0.5 block text-[13px] font-semibold text-muted">{o.note}</span>
      </span>
      <Icon name="down" className="-rotate-90 shrink-0 text-xl text-royal" />
    </button>
  );
  const section = (title: string, list: Option[]) =>
    list.length > 0 && (
      <div className="space-y-2">
        <p className="mt-3 text-[13px] font-black uppercase tracking-wider text-muted">{title}</p>
        {list.map(row)}
      </div>
    );

  return (
    <>
      <h4 className="mt-4 text-[22px] font-black leading-tight tracking-tight text-navy">Who plays with {partner}?</h4>
      <p className="mt-0.5 text-help">{partner}'s team keeps its points and its place.</p>
      {best ? (
        <div className="mt-3 rounded-2xl bg-navy p-4 text-white" data-testid="suggested">
          <p className="text-[12px] font-black uppercase tracking-[0.14em] text-lime">{picked ? "Your pick" : "Best choice"}</p>
          <div className="mt-2 flex items-center gap-3">
            <span className="flex shrink-0 -space-x-2 *:ring-2 *:ring-white/40">
              {best.ids.map((id) => (
                <Avatar key={id} name={nameOf(id)} photo={d.players.find((p) => p.id === id)?.photo} />
              ))}
            </span>
            <span className="min-w-0">
              <span className="block text-[22px] font-black leading-tight">{names(best.ids)}</span>
              <span className="block text-sm font-semibold text-white/80">{best.note}</span>
            </span>
          </div>
          {best.canStay ? (
            <div className="mt-3 grid grid-cols-2 gap-1 rounded-2xl bg-white/10 p-1" role="group" aria-label="For how long">
              {[
                { on: false, text: "Just this game" },
                { on: true, text: "Rest of the night" },
              ].map((o) => (
                <button
                  key={o.text}
                  type="button"
                  aria-pressed={rest === o.on}
                  onClick={() => setRest(o.on)}
                  className={cls("min-h-11 rounded-xl px-1 text-[15px] font-extrabold", rest === o.on ? "bg-white text-navy" : "text-white")}
                >
                  {o.text}
                </button>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm font-semibold">{best.kind === "team" ? `${missing} and ${partner} sit this one out.` : `Just this game. ${missing} is back for the next one.`}</p>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={go}
            className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-lime px-3 text-lg font-black text-navy active:brightness-95 disabled:opacity-60"
          >
            {busy ? <Spinner className="size-5" /> : <Icon name="check" />}{" "}
            {best.kind === "team" ? `Put ${best.ids.map((id) => first(nameOf(id))).join(" and ")} on` : `${first(nameOf(best.ids[0]))} plays with ${partner}`}
          </button>
        </div>
      ) : (
        <p className="mt-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm font-semibold text-[#6b3f00]">Nobody else can come on right now.</p>
      )}
      {section(`Someone else plays with ${partner}`, others.filter((o) => o.kind === "player"))}
      {section("Another team takes the court", others.filter((o) => o.kind === "team"))}
    </>
  );
}
