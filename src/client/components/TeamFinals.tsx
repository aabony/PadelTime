import { useState } from "react";
import type { ReactNode } from "react";
import { courtLabel } from "../../shared/courts";
import { finalsBoard, outcomeOf, teamOf } from "../../shared/teamNight";
import type { FinalPlace } from "../../shared/teamNight";
import type { MatchRow, RoundRow, SessionDetail, StandingRow } from "../../shared/types";
import { Api } from "../lib/api";
import { Icon, Medal } from "./Icon";
import { ScoreEntry } from "./ScoreEntry";
import { RowName, perGame } from "./StandingsTable";
import { SwitchPlayers, SwitchSmall } from "./SwitchPlayers";
import { Duo } from "./TeamFaces";
import { Badge, Button, Modal, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

const first = (name: string) => name.split(" ")[0] || name;

/** A team's two names as people say them, "Dana + Eli", with a last initial only when two people share a first name. */
export function shortNames(d: { players: { id: string; name: string; status?: string }[] }): (id: string) => string {
  const here = d.players.filter((p) => p.status !== "dropped");
  const count = new Map<string, number>();
  for (const p of here) count.set(first(p.name), (count.get(first(p.name)) ?? 0) + 1);
  const byId = new Map(d.players.map((p) => [p.id, p.name]));
  return (id) => {
    const name = byId.get(id) ?? "?";
    const words = name.split(" ").filter(Boolean);
    return (count.get(first(name)) ?? 0) > 1 && words.length > 1 ? `${words[0]} ${words[words.length - 1][0]}` : first(name);
  };
}

/** The table during the night: points a game, and a line under the last team the finals take. */
export function TeamTable({ d }: { d: SessionDetail }) {
  const rows = (d.teamStandings ?? []).filter((r) => r.played > 0);
  const cut = d.teamFinals;
  const name = shortNames(d);
  return (
    <section className="rounded-3xl border border-line bg-white p-4" data-testid="team-table">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-xl font-black leading-tight tracking-tight text-navy">Team standings</h2>
        <span className="text-xs font-bold text-muted">{cut > 0 ? "points a game" : "points"}</span>
      </div>
      {rows.length === 0 ? (
        <p className="mt-2 text-help">The first score starts the table.</p>
      ) : (
        <ol className="mt-1">
          {rows.map((r, i) => (
            <li
              key={r.playerId}
              className={cls(
                "flex items-center gap-3 px-1 py-1.5",
                cut > 0 && i === cut && "border-t-2 border-dashed border-royal",
                !!d.myPlayerId && r.members?.includes(d.myPlayerId) && "rounded-lg bg-lime-soft",
              )}
            >
              <span className={cls("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black", i < Math.max(cut, 1) ? "bg-lime text-navy" : "bg-canvas text-help")}>{i + 1}</span>
              <span className="min-w-0 flex-1">
                <b className="block text-[15px] text-navy"><RowName row={r} players={d.players.map((p) => ({ ...p, name: name(p.id) }))} /></b>
                {r.subNote && <span className="block text-xs text-help">{r.subNote}</span>}
              </span>
              <span className="text-xs text-help">
                {r.played} {r.played === 1 ? "game" : "games"}
              </span>
              <b className="tabular min-w-10 text-right text-navy">{cut > 0 ? perGame(r) : r.points}</b>
            </li>
          ))}
        </ol>
      )}
      {cut > 0 && rows.length > cut && <p className="mt-1 text-sm text-help">{d.finals ? "Teams above the line are in the finals." : "Teams above the line play the finals."}</p>}
    </section>
  );
}

const CourtLine = ({ children }: { children: ReactNode }) => <span className="block text-sm font-bold text-help">{children}</span>;

/** Semifinals, the final, third place, and the courts that keep playing next to them. */
export function FinalsView({ d, isOrganizer, run, busyKey }: { d: SessionDetail; isOrganizer: boolean; run: Run; busyKey: string | null }) {
  const [scoring, setScoring] = useState<string | null>(null);
  const [swapping, setSwapping] = useState<string | null>(null);
  const { semis, final, third } = finalsBoard(d.teamFinals, d.finalsRounds);
  const name = shortNames(d);
  const team = (ids: string[]) => ids.map(name).join(" + ");
  const court = (n: number) => `Court ${courtLabel(d.courtLabels, n)}`;
  const photo = (id: string) => ({ name: d.players.find((p) => p.id === id)?.name ?? "?", photo: d.players.find((p) => p.id === id)?.photo });
  // Seeds by the table the semifinals were drawn from: 1 v 4 on the first court, 2 v 3 on the second.
  const seeds: [number, number][] = [
    [1, 4],
    [2, 3],
  ];
  const settled = semis.filter((m) => outcomeOf(m)).length;
  const won = outcomeOf(final);
  const title = won ? `${team(final![won.won])} win` : final ? (final.scoreA == null ? "The final is on" : "The final") : settled === 1 ? "One semifinal to go" : "Semifinals are on";
  const all = d.finalsRounds.flatMap((r) => r.matches.map((m) => ({ m, r })));
  const open = all.find((x) => x.m.id === scoring)?.m;
  const swap = all.find((x) => x.m.id === swapping);
  const firstFree = (d.teamFinals === 4 ? 2 : 1) + 1;
  const others = Array.from({ length: Math.max(0, d.courts - firstFree + 1) }, (_, i) => firstFree + i);


  const actions = (m: MatchRow, where: string) =>
    isOrganizer && (
      <span className="flex shrink-0 items-center gap-2">
        {m.scoreA == null && <SwitchSmall label={`Switch players, ${where}`} onClick={() => setSwapping(m.id)} />}
        <Button size="sm" variant={m.scoreA == null ? "primary" : "subtle"} aria-label={`${m.scoreA == null ? "Enter" : "Edit"} score, ${where}`} onClick={() => setScoring(m.id)}>
          {m.scoreA == null ? "Enter score" : "Edit"}
        </Button>
      </span>
    );
  const sides = (m: MatchRow, seed?: [number, number]): ReactNode =>
    (["a", "b"] as const).map((side, i) => {
      const score = side === "a" ? m.scoreA : m.scoreB;
      const out = outcomeOf(m);
      return (
        <div key={side} className="mt-2 flex items-center gap-3">
          {seed ? (
            <span className={cls("flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-black", out?.won === side ? "bg-lime text-navy" : "bg-canvas text-help")}>{seed[i]}</span>
          ) : (
            <Duo a={photo(m[side][0])} b={photo(m[side][1])} size="sm" />
          )}
          <b className={cls("min-w-0 flex-1 text-[18px]", out?.lost === side ? "text-muted" : "text-navy")}>{team(m[side])}</b>
          {score != null && <b className={cls("tabular text-xl", out?.lost === side ? "text-muted" : "text-navy")}>{score}</b>}
        </div>
      );
    });

  const theFinal = (final || d.teamFinals === 4) && (
        <section className={"rounded-2xl border-2 border-royal bg-royal-soft p-4"} data-testid="the-final">
          <div className="flex items-center justify-between gap-2">
            <h3 className="whitespace-nowrap text-xl font-black text-navy">The final
              <CourtLine>{court(final?.court ?? 1)}</CourtLine>
            </h3>
            {final && actions(final, "the final")}
          </div>
          {final
            ? sides(final)
            : semis.map((m, i) => {
                const out = outcomeOf(m);
                return (
                  <div key={m.id} className="mt-2 flex items-center gap-3">
                    {out ? (
                      <Duo a={photo(m[out.won][0])} b={photo(m[out.won][1])} />
                    ) : (
                      <span aria-hidden className="flex size-11 items-center justify-center rounded-full border-2 border-dashed border-line-strong bg-white font-black text-muted">
                        ?
                      </span>
                    )}
                    <b className={cls("text-[18px]", out ? "text-navy" : "text-help")}>{out ? team(m[out.won]) : `Winner of semifinal ${i + 1}`}</b>
                  </div>
                );
              })}
        </section>
      );
  const thirdPlace = d.teamFinals === 4 && (
        <section className="rounded-2xl border border-line bg-white p-4" data-testid="third-place">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-black text-navy">Third place
              <CourtLine>{court(third?.court ?? Math.min(2, d.courts))}</CourtLine>
            </h3>
            {third && actions(third, "third place")}
          </div>
          {third ? sides(third) : <p className="mt-1 text-help">The two teams that lose their semifinal</p>}
        </section>
      );
  const semifinals = semis.map((m, i) => (
        <section key={m.id} className={"rounded-2xl border border-line bg-white p-4"} data-testid="semifinal">
          <div className="flex items-center justify-between gap-2">
            <h3 className="whitespace-nowrap text-lg font-black text-royal">
              Semifinal {i + 1}
              <CourtLine>{court(m.court)}</CourtLine>
            </h3>
            {outcomeOf(m) && !isOrganizer ? <Badge tone="emerald">Final score</Badge> : actions(m, `semifinal ${i + 1}`)}
          </div>
          {sides(m, seeds[i])}
        </section>
      ));

  return (
    <div className="space-y-3" data-testid="finals">
      <div className="rounded-3xl bg-navy px-5 py-6 text-white">
        <p className="font-black uppercase tracking-wider text-lime">
          <Icon name="trophy" /> Finals
        </p>
        <h2 className="mt-1 text-[32px] font-black leading-tight">{title}</h2>
      </div>

      {!final && semifinals}
      {theFinal}
      {thirdPlace}

      {!won &&
        others.map((n) => {
          const on = lastOn(d.funRounds, n);
          return (
            <section key={n} className="rounded-2xl border border-line bg-white p-4" data-testid="fun-court">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-black text-navy">{court(n)} stays busy</h3>
                {isOrganizer && (
                  <Button size="sm" variant="secondary" busy={busyKey === `fun-${n}`} aria-label={`Next game, ${court(n)}`} onClick={() => run(`fun-${n}`, () => Api.nextFunGame(d.id, n))}>
                    Next game
                  </Button>
                )}
              </div>
              {on && (
                <p className="mt-2 text-[17px] font-bold leading-snug text-navy">
                  {team(on.a)} <span className="text-muted">vs</span> {team(on.b)}
                </p>
              )}
              <p className="mt-1 text-help">Just for fun. It doesn't change the table.</p>
            </section>
          );
        })}

      {final && semifinals}

      {open && (
        <Modal open onClose={() => setScoring(null)} title={open.id === final?.id ? "Score of the final" : open.id === third?.id ? "Score, third place" : "Score of the semifinal"}>
          <ScoreEntry
            decider
            total={d.pointsPerMatch}
            teamA={team(open.a)}
            teamB={team(open.b)}
            initialA={open.scoreA}
            busy={busyKey === `score-${open.id}`}
            submitLabel="Save score"
            onSubmit={(a, b) =>
              run(`score-${open.id}`, async () => {
                await Api.score(open.id, a, b);
                setScoring(null);
              })
            }
          />
        </Modal>
      )}
      {swap && <SwitchPlayers onClose={() => setSwapping(null)} d={d} m={swap.m} round={swap.r} nameOf={(id) => d.players.find((p) => p.id === id)?.name ?? "?"} run={run} busyKey={busyKey} />}
    </div>
  );
}

const lastOn = (rounds: RoundRow[], court: number): MatchRow | undefined =>
  [...rounds]
    .sort((a, b) => b.number - a.number)
    .flatMap((r) => r.matches)
    .find((m) => m.court === court);

/** Who finished where: the finals' places, and that the points table has the rest. */
export function FinalPlaces({ places, table, players }: { places: FinalPlace[]; table: StandingRow[]; players: { id: string; name: string; page?: string | null }[] }) {
  const row = (key: string) => table.find((r) => r.playerId === key);
  const named = (key: string) => {
    const r = row(key);
    return r ? <RowName row={r} players={players} /> : "A team";
  };
  const played = table.filter((r) => r.played > 0).length;
  return (
    <div data-testid="final-places">
      <ol className="mt-1 divide-y divide-line">
        {places.map((p) => (
          <li key={p.key} className="flex items-center gap-3 py-2.5">
            {p.place <= 3 ? (
              <span className="text-2xl">
                <Medal place={p.place as 1 | 2 | 3} />
              </span>
            ) : (
              <span className="flex w-6 justify-center font-black text-help">{p.place}</span>
            )}
            <span className="min-w-0">
              <b className="block text-[17px] text-navy">{named(p.key)}</b>
              <span className="text-sm text-help">{[p.how, row(p.key)?.subNote].filter(Boolean).join(". ")}</span>
            </span>
          </li>
        ))}
      </ol>
      {played > places.length && (
        <p className="border-t border-line pt-3 text-sm text-help">
          {played === places.length + 1 ? `Place ${played} follows` : `Places ${places.length + 1} to ${played} follow`} the points table.
        </p>
      )}
    </div>
  );
}

/** "10 – 6 in the final", from the finals' rounds. */
export function finalScore(d: Pick<SessionDetail, "teamFinals" | "finalsRounds">): string | null {
  const { final } = finalsBoard(d.teamFinals, d.finalsRounds);
  const out = outcomeOf(final);
  if (!final || !out) return null;
  return `${Math.max(final.scoreA!, final.scoreB!)} – ${Math.min(final.scoreA!, final.scoreB!)} in the final`;
}

/** The games a player's team played, finals included. */
export function yourNight(d: SessionDetail): { games: number; wins: number } | null {
  const row = d.teamStandings?.find((r) => !!d.myPlayerId && r.members?.includes(d.myPlayerId));
  if (!row) return null;
  let { played: games, wins } = row;
  for (const m of d.finalsRounds.flatMap((r) => r.matches)) {
    const out = outcomeOf(m);
    const side = teamOf(m, "a") === row.playerId ? "a" : teamOf(m, "b") === row.playerId ? "b" : null;
    if (!out || !side) continue;
    games++;
    if (out.won === side) wins++;
  }
  return games > 0 ? { games, wins } : null;
}
