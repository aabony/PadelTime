import { useState } from "react";
import { isIn, partnerIn, singles, teamsIn } from "../../shared/teamNight";
import type { PlayerRow, SessionDetail } from "../../shared/types";
import { Api } from "../lib/api";
import { Icon } from "./Icon";
import { LevelBalls } from "./PlayerArt";
import { Duo, Face } from "./TeamFaces";
import { shortNames } from "./TeamFinals";
import { Badge, Button, Modal, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

const SHOWN = 5;

/** The organizer's view of who's a team: set, waiting for a yes, and alone. */
export function TeamsCard({ d, run, busyKey }: { d: SessionDetail; run: Run; busyKey: string | null }) {
  const [all, setAll] = useState(false);
  /** Who's getting a (new) partner, and which team is open. */
  const [pairing, setPairing] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const name = shortNames(d);
  const teams = teamsIn(d.players);
  const alone = singles(d.players);
  const inCount = d.players.filter(isIn).length;
  const byId = new Map(d.players.map((p) => [p.id, p]));
  // Asked and not answered: shown as a pair, not as two people on their own.
  const asking = alone.flatMap((p) => {
    const q = p.askedId ? byId.get(p.askedId) : undefined;
    return q && q.status !== "dropped" && !partnerIn(d.players, q) ? [[p, q] as const] : [];
  });
  const waiting = asking.filter(([p, q], i) => !asking.slice(0, i).some(([a, b]) => a.id === p.id || b.id === p.id || a.id === q.id || b.id === q.id));
  const inWaiting = new Set(waiting.flatMap(([p, q]) => [p.id, q.id]));
  const single = alone.filter((p) => !inWaiting.has(p.id));
  const pair = (a: string, b: string | null) =>
    run(`pt-${a}`, async () => {
      await Api.playerAction(d.id, a, "set_partner", { partnerId: b });
      setPairing(null);
      setEditing(null);
    });
  const shown = all ? teams : teams.slice(0, SHOWN);
  const editTeam = teams.find(([a]) => a.id === editing);
  const heading = "font-black text-navy";

  return (
    <section className="rounded-3xl border border-line bg-white p-4" data-testid="teams">
      <div className="flex items-baseline justify-between">
        <h2 className="text-xl font-black leading-tight tracking-tight text-navy">Teams</h2>
        <span className="tabular text-sm font-bold text-navy">
          {inCount} <span className="font-medium text-muted">/ {d.maxPlayers} players</span>
        </span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        {(
          [
            [teams.length, "set", "bg-mint-soft text-mint-dark"],
            [waiting.length, "waiting", "bg-amber-soft text-[#8a5200]"],
            [single.length, "alone", "bg-royal-soft text-royal-dark"],
          ] as const
        ).map(([n, label, tone]) => (
          <p key={label} className={cls("rounded-2xl py-2 font-bold", tone)}>
            <b className="block text-2xl font-black leading-none">{n}</b>
            <span className="text-sm">{label}</span>
          </p>
        ))}
      </div>

      {single.length > 0 && (
        <>
          <h3 className={cls("mt-5", heading)}>Alone</h3>
          <ul className="divide-y divide-line">
            {single.map((p) => (
              <li key={p.id} className="flex items-center gap-2.5 py-2">
                <Face who={p} size="sm" />
                <b className="min-w-0 flex-1 truncate text-navy">
                  {p.name}
                  {p.sub && <span className="ml-1.5 text-xs font-bold text-royal">first sub</span>}
                </b>
                {p.level != null && <LevelBalls level={p.level} className="text-navy" />}
                {alone.length > 1 && (
                  <Button size="sm" variant="secondary" aria-label={`Pair ${p.name}`} onClick={() => setPairing(p.id)}>
                    Pair
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {alone.length > 1 && (
        <>
          <Button className="mt-2 w-full" busy={busyKey === "match"} onClick={() => run("match", () => Api.matchTeams(d.id))}>
            <Icon name="shuffle" /> Match them for me
          </Button>
          <p className="mt-2 text-sm text-help">Stronger with newer. With an odd number, the last to join is the sub.</p>
        </>
      )}

      {waiting.length > 0 && (
        <>
          <h3 className={cls("mt-5", heading)}>Waiting for a yes</h3>
          {waiting.map(([p, q]) => (
            <div key={p.id} className="flex items-center gap-2.5 py-2">
              <Duo a={p} b={q} size="sm" />
              <b className="min-w-0 flex-1 text-[15px] text-navy">
                {name(p.id)} asked {name(q.id)}
              </b>
              <Button size="sm" variant="secondary" busy={busyKey === `pt-${p.id}`} aria-label={`Make ${p.name} and ${q.name} a team`} onClick={() => pair(p.id, q.id)}>
                Set it
              </Button>
            </div>
          ))}
        </>
      )}

      {teams.length > 0 && (
        <>
          <h3 className={cls("mt-5", heading)}>Set</h3>
          <ul className="divide-y divide-line">
            {shown.map(([a, b]) => {
              const unpaid = [a, b].filter((p) => p.owes).length;
              return (
                <li key={a.id} className="flex items-center gap-2.5 py-2">
                  <Duo a={a} b={b} size="sm" />
                  <b className="min-w-0 flex-1 text-[15px] text-navy">
                    {name(a.id)} & {name(b.id)}
                  </b>
                  {unpaid > 0 && (
                    <Badge tone="amber" className="!text-[#8a5200]">
                      {unpaid} unpaid
                    </Badge>
                  )}
                  <button
                    type="button"
                    aria-label={`Change ${a.name} and ${b.name}`}
                    className="flex size-10 items-center justify-center rounded-full text-muted hover:bg-line"
                    onClick={() => setEditing(a.id)}
                  >
                    <Icon name="edit" />
                  </button>
                </li>
              );
            })}
          </ul>
          {teams.length > SHOWN && (
            <button type="button" className="mx-auto block min-h-11 px-3 font-bold text-royal" onClick={() => setAll(!all)}>
              {all ? "Show fewer" : `${teams.length - SHOWN} more ${teams.length - SHOWN === 1 ? "team" : "teams"}`}
            </button>
          )}
        </>
      )}

      {editTeam && !pairing && (
        <Modal sheet open onClose={() => setEditing(null)} title={`${name(editTeam[0].id)} & ${name(editTeam[1].id)}`}>
          <div className="space-y-2.5">
            {editTeam.map((p) => (
              <Button key={p.id} className="w-full" size="lg" variant="secondary" onClick={() => setPairing(p.id)}>
                New partner for {name(p.id)}
              </Button>
            ))}
            <Button className="w-full" size="lg" variant="outline" busy={busyKey === `pt-${editTeam[0].id}`} onClick={() => pair(editTeam[0].id, null)}>
              Split them up
            </Button>
          </div>
        </Modal>
      )}
      {pairing && byId.has(pairing) && (
        <PairSheet d={d} p={byId.get(pairing)!} name={name} alone={alone} teams={teams} busy={busyKey === `pt-${pairing}`} onPick={(id) => pair(pairing, id)} onClose={() => (setPairing(null), setEditing(null))} />
      )}
    </section>
  );
}

/** Everyone who could be this player's partner: people on their own first, then people with a team. */
function PairSheet({
  d,
  p,
  name,
  alone,
  teams,
  busy,
  onPick,
  onClose,
}: {
  d: SessionDetail;
  p: PlayerRow;
  name: (id: string) => string;
  alone: PlayerRow[];
  teams: [PlayerRow, PlayerRow][];
  busy: boolean;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const free = alone.filter((q) => q.id !== p.id);
  const taken = teams.filter((t) => !t.some((q) => q.id === p.id)).flat();
  const row = (q: PlayerRow, note?: string) => (
    <button
      key={q.id}
      type="button"
      disabled={busy}
      onClick={() => onPick(q.id)}
      className="flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line px-3 py-2 text-left active:border-royal active:bg-royal-soft disabled:opacity-50"
    >
      <Face who={q} size="sm" />
      <span className="min-w-0 flex-1">
        <b className="block truncate text-navy">{q.name}</b>
        {note && <span className="block text-sm text-help">{note}</span>}
      </span>
      {q.level != null && <LevelBalls level={q.level} className="text-navy" />}
    </button>
  );
  return (
    <Modal sheet open onClose={onClose} title={`Who plays with ${name(p.id)}?`}>
      <div className="space-y-2">
        {free.map((q) => row(q))}
        {free.length === 0 && <p className="text-help">Nobody is on their own right now.</p>}
      </div>
      {taken.length > 0 && (
        <details className="mt-4">
          <summary className="min-h-11 cursor-pointer font-bold text-royal">Someone who already has a partner</summary>
          <p className="mb-2 text-sm text-help">Their partner goes back to being alone.</p>
          <div className="space-y-2">{taken.map((q) => row(q, `With ${name(partnerIn(d.players, q)!.id)}`))}</div>
        </details>
      )}
    </Modal>
  );
}
