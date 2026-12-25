import { useState } from "react";
import { courtLabel } from "../../shared/courts";
import { liveRounds } from "../../shared/courtBoard";
import { pointsPerGame } from "../../shared/standings";
import { suggestSwap, swapChoices, teamSwapChoices } from "../../shared/swapChoices";
import type { SwapChoice } from "../../shared/swapChoices";
import type { MatchRow, RoundRow, SessionDetail } from "../../shared/types";
import { Api } from "../lib/api";
import { Icon } from "./Icon";
import { TeamSwitch } from "./TeamSwitch";
import { Avatar, Button, Modal, Spinner, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

// Each game's two teams get a colour band — on the court card and in the switch
// sheet — so whoever runs the night can tell who's partnered with whom at a glance.
export const TEAM_BAND = ["border-royal", "border-amber-dark"] as const;
const TEAM_DOT = ["bg-royal", "bg-amber-dark"] as const;

const first = (name: string) => name.split(" ")[0] || name;

/** The one way to change who's on a court: the same button on the game being played and on the next one. */
export function SwitchButton({ label, onClick, className }: { label: string; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={cls(
        "flex min-h-14 items-center justify-center gap-1 whitespace-nowrap rounded-2xl border-2 border-navy bg-white px-1 text-[15px] font-black text-navy transition-colors select-none active:bg-line",
        className,
      )}
      aria-label={label}
      onClick={onClick}
    >
      <Icon name="swap" className="text-xl" />
      Switch players
    </button>
  );
}

/** The same button where there's little room: a team night's compact courts and the finals. */
export function SwitchSmall({ label, onClick, dark = false }: { label: string; onClick: () => void; dark?: boolean }) {
  return (
    <button
      type="button"
      className={cls(
        "flex min-h-11 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-xl border-2 px-2.5 text-[14px] font-black select-none",
        dark ? "border-white/70 text-white active:bg-white/15" : "border-navy bg-white text-navy active:bg-line",
      )}
      aria-label={label}
      onClick={onClick}
    >
      <Icon name="swap" className="text-lg" /> Switch
    </button>
  );
}

/**
 * Someone isn't at the court when their game is called. Built for one thumb at a
 * busy court, and the same for a game being played and the next one up:
 * tap who's missing, and the app says who comes on. One tap takes it; everyone
 * else who could is listed underneath. The missing player sits this round out
 * and is back in for the one after. On a team night someone plays in their
 * place and the team keeps its points, or another team takes the court.
 */
export function SwitchPlayers({
  onClose,
  d,
  m,
  round,
  nameOf,
  run,
  busyKey,
}: {
  onClose: () => void;
  d: SessionDetail;
  m: MatchRow;
  round: RoundRow;
  nameOf: (id: string) => string;
  run: Run;
  busyKey: string | null;
}) {
  const [out, setOut] = useState<string | null>(null);
  const teams = d.fixedTeams;
  const label = (court: number) => `Court ${courtLabel(d.courtLabels, court)}`;
  const byId = new Map(d.players.map((p) => [p.id, p]));
  const names = (ids: string[]) => ids.map(nameOf).join(" + ");
  const inRound = new Set([...round.byes, ...round.matches.flatMap((x) => [...x.a, ...x.b])]);
  // Beginner court: the pools don't mix, so only the same pool can come on (the Newbie tag moves people across).
  const newbie = (id: string) => !!byId.get(id)?.newbie;
  const samePool = (id: string) => !(d.poolsActive || d.coachedActive) || newbie(id) === newbie(m.a[0]);
  const here = d.players.filter((p) => p.status === "checked_in" && !inRound.has(p.id) && samePool(p.id)).map((p) => p.id);
  const away = new Set(d.players.filter((p) => p.awayRound === round.number).map((p) => p.id));
  const { upNext } = liveRounds(d.rounds);
  const isNext = upNext?.id === round.id;

  const outTeam = out == null ? [] : (m.a.includes(out) ? m.a : m.b);
  const mate = outTeam.find((x) => x !== out);
  const common = { rounds: d.rounds, round, game: m, here, away, now: Date.now() };
  const choices: SwapChoice[] = !out
    ? []
    : teams
      ? teamSwapChoices({ ...common, partners: new Map(d.players.flatMap((p) => (p.partnerId ? [[p.id, p.partnerId] as const] : []))) })
      : swapChoices({ ...common, out, allowed: samePool, genders: Object.fromEntries(d.players.map((p) => [p.id, p.gender])), mixedPairs: d.mixedPairs });
  const rows = new Map(d.standings.map((r) => [r.playerId, r]));
  const best = out
    ? suggestSwap(choices, { mate: teams ? undefined : mate, rounds: d.rounds, out, perGame: (id) => (rows.has(id) ? pointsPerGame(rows.get(id)!) : -1) })
    : null;

  const busy = busyKey === "swap";
  const put = (c: SwapChoice) =>
    run("swap", async () => {
      await Api.swapPlayer(d.id, round.id, out!, c.ids[0]);
      onClose();
    });

  const facts = (c: SwapChoice) => {
    const bits: string[] = [];
    if (c.away) bits.push("taking this one off");
    if (c.group === "busy") bits.push(`playing on ${label(c.onCourt!)} now`);
    else if (c.group === "trade") bits.push(`trades places · ${label(c.tradeCourt!)}`);
    else if (c.late) bits.push("just arrived");
    bits.push(`${c.games} game${c.games === 1 ? "" : "s"}`);
    if (c.group !== "busy" && c.restMin != null) bits.push(c.restMin < 1 ? "just finished" : `resting ${c.restMin} min`);
    if (c.upNextOn != null && c.group !== "busy") bits.push(`also up next on ${label(c.upNextOn)}`);
    if (c.sameGender === false) bits.push("other gender");
    return bits.join(" · ");
  };

  const pickRow = (c: SwapChoice) => (
    <button
      key={`${c.group}-${c.ids.join()}`}
      type="button"
      disabled={busy}
      onClick={() => put(c)}
      className={cls(
        "flex min-h-16 w-full items-center gap-3 rounded-2xl border-2 px-3.5 py-2 text-left disabled:opacity-50",
        c.group === "busy" ? "border-amber-soft bg-amber-soft/60 active:border-amber-dark" : "border-line bg-white active:border-royal active:bg-royal-soft",
      )}
    >
      {c.team != null && <span aria-hidden className={cls("h-9 w-1.5 shrink-0 rounded-full", TEAM_DOT[c.team])} />}
      <span className="min-w-0 flex-1">
        <span className="block text-[18px] font-extrabold leading-tight text-navy">{names(c.ids)}</span>
        <span className={cls("mt-0.5 block text-[13px] font-semibold", c.group === "busy" ? "text-[#6b3f00]" : "text-muted")}>{facts(c)}</span>
      </span>
      <Icon name="down" className="-rotate-90 shrink-0 text-xl text-royal" />
    </button>
  );
  const section = (title: string, list: SwapChoice[], hint?: string) =>
    list.length > 0 && (
      <div className="space-y-2">
        <p className="mt-3 text-[13px] font-black uppercase tracking-wider text-muted">
          {title}
          {hint && <span className="ml-1 font-semibold normal-case tracking-normal text-help">{hint}</span>}
        </p>
        {list.map(pickRow)}
      </div>
    );
  const others = choices.filter((c) => c !== best);

  const missingTile = (id: string) => (
    <button
      key={id}
      type="button"
      onClick={() => setOut(id)}
      className="flex min-h-16 items-center rounded-2xl border-2 border-line bg-white px-3.5 py-2 text-left text-[18px] font-extrabold leading-tight text-navy active:border-royal active:bg-royal-soft"
    >
      {nameOf(id)}
    </button>
  );

  return (
    <Modal sheet open onClose={onClose} title={`${label(m.court)}, ${round.track === "finals" ? "finals" : isNext ? "next game" : "this game"}`}>
      {!out ? (
        <>
          <p className="mb-3 text-[22px] font-black leading-tight tracking-tight text-navy">Who's not playing this one?</p>
          <div className="space-y-2">
            {[m.a, m.b].map((side, t) => (
              <div key={t} className={cls("rounded-2xl border-l-[6px] bg-canvas p-2", TEAM_BAND[t])}>
                <div className="grid grid-cols-2 gap-2">{side.map(missingTile)}</div>
              </div>
            ))}
          </div>
        </>
      ) : (
        <>
          {/* Who's sitting out, pinned at the top with a way back. */}
          <div className={cls("flex items-center justify-between gap-2 rounded-2xl border-l-[6px] bg-canvas px-3.5 py-2.5", TEAM_BAND[m.a.includes(out) ? 0 : 1])}>
            <div className="min-w-0">
              <p className="text-[18px] font-extrabold leading-tight text-navy">{nameOf(out)}</p>
              <p className="text-[13px] font-semibold text-help">{teams ? "Isn't here" : "Sits out this game only"}</p>
            </div>
            <button type="button" className="min-h-11 shrink-0 rounded-xl px-3 text-[15px] font-extrabold text-royal active:bg-royal-soft" onClick={() => setOut(null)}>
              Change
            </button>
          </div>
          {teams ? (
            <TeamSwitch d={d} m={m} round={round} out={out} mate={mate!} teams={choices} bestTeam={best} nameOf={nameOf} run={run} busyKey={busyKey} onClose={onClose} />
          ) : best ? (
            <div className="mt-3 rounded-2xl bg-navy p-4 text-white" data-testid="suggested">
              <p className="text-[12px] font-black uppercase tracking-[0.14em] text-lime">{best.group === "busy" ? "Best of who's left" : "Best choice"}</p>
              <div className="mt-2 flex items-center gap-3">
                <span className="flex shrink-0 -space-x-2 *:ring-2 *:ring-white/40">
                  {best.ids.map((id) => (
                    <Avatar key={id} name={nameOf(id)} photo={byId.get(id)?.photo} />
                  ))}
                </span>
                <span className="min-w-0">
                  <span className="block text-[22px] font-black leading-tight">{names(best.ids)}</span>
                  <span className="block text-sm font-semibold text-white/80">{facts(best)}</span>
                </span>
              </div>
              {best.group === "busy" && (
                <p className="mt-2 text-sm font-semibold text-white">Nobody is free, so this court waits until {best.ids.length > 1 ? "they finish" : `${first(nameOf(best.ids[0]))} finishes`}.</p>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => put(best)}
                className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-lime px-3 text-lg font-black text-navy active:brightness-95 disabled:opacity-60"
              >
                {busy ? <Spinner className="size-5" /> : <Icon name="check" />} Put {best.ids.map((id) => first(nameOf(id))).join(" and ")} on
              </button>
            </div>
          ) : (
            <p className="mt-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm font-semibold text-[#6b3f00]">
              {others.length > 0 ? "Everyone else has a game this round. You can trade with another court." : "Nobody else can come on right now."}
            </p>
          )}
          {!teams && (
            <>
              {section("Or pick someone else", others.filter((c) => c.group === "ready"), "free now")}
              {section("Still playing a game", others.filter((c) => c.group === "busy"), "this court waits for them")}
              {section("Trade with another court", others.filter((c) => c.group === "trade"), "both keep playing")}
            </>
          )}
        </>
      )}
    </Modal>
  );
}

/** Who's taking the current or next round off, each with one tap to bring them back. */
export function SittingOut({ d, run, busyKey }: { d: SessionDetail; run: Run; busyKey: string | null }) {
  const { playing, upNext } = liveRounds(d.rounds);
  const rounds = [playing, upNext].filter((r): r is RoundRow => !!r && !r.complete);
  const off = d.players.filter((p) => p.status === "checked_in" && rounds.some((r) => r.number === p.awayRound && r.byes.includes(p.id)));
  if (off.length === 0) return null;
  // A team comes back together: one row for the two.
  const shown = off.filter((p) => !(d.fixedTeams && off.some((q) => q.id === p.partnerId && q.id < p.id)));
  return (
    <section className="rounded-2xl border border-line bg-white px-4 py-2" data-testid="sitting-out">
      {shown.map((p) => {
        const mate = d.fixedTeams ? off.find((q) => q.id === p.partnerId) : undefined;
        return (
          <div key={p.id} className="flex items-center gap-3 border-line py-1.5 not-first:border-t">
            <Avatar name={p.name} photo={p.photo} size="sm" />
            <p className="min-w-0 flex-1 leading-tight">
              <b className="block truncate text-navy">{mate ? `${p.name} + ${mate.name}` : p.name}</b>
              <span className="text-[13px] text-help">Out for round {p.awayRound} only</span>
            </p>
            <Button
              size="sm"
              variant="secondary"
              busy={busyKey === `back-${p.id}`}
              aria-label={`${p.name} is back`}
              onClick={() => run(`back-${p.id}`, () => Api.playerBack(d.id, p.id))}
            >
              Back
            </Button>
          </div>
        );
      })}
    </section>
  );
}
