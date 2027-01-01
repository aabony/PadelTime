import { useState } from "react";
import type { IconName } from "../../shared/icons";
import { nightsText } from "../../shared/joinRequests";
import type { RequestAction, RequestRow } from "../../shared/joinRequests";
import { levelMeta } from "../../shared/levels";
import type { PlayerRow, SessionDetail } from "../../shared/types";
import { Api } from "../lib/api";
import { ask } from "./Ask";
import { Icon } from "./Icon";
import { PlayerLink } from "./PlayerLink";
import { GenderMark } from "./PlayerSheet";
import { Avatar, Button, Card, Input, Modal, SectionHeader, Spinner, cls } from "./ui";

// The organizer's guest list on a night with approval: who asked, who's in, who's
// waiting, and a status on each row that opens the choices when it's tapped.

type Run = (key: string, fn: () => Promise<unknown>) => void;
export type GuestFilter = "approved" | "pending" | "waitlist" | "declined" | "cantgo";
type Lists = Record<GuestFilter, { players: PlayerRow[]; requests: RequestRow[] }>;

const LOOK: Record<GuestFilter, { label: string; icon: IconName; tone: string }> = {
  approved: { label: "Approved", icon: "check", tone: "text-mint-dark" },
  pending: { label: "Pending", icon: "clock", tone: "text-amber-dark" },
  waitlist: { label: "Waitlist", icon: "levels", tone: "text-royal" },
  declined: { label: "Declined", icon: "x", tone: "text-rose-dark" },
  cantgo: { label: "Can't go", icon: "signout", tone: "text-muted" },
};
const ORDER = Object.keys(LOOK) as GuestFilter[];

export function guestLists(d: SessionDetail): Lists {
  const players = (...s: PlayerRow["status"][]) => d.players.filter((p) => s.includes(p.status));
  const requests = (s: RequestRow["status"]) => d.requests.filter((r) => r.status === s);
  // Someone who gave up their spot and then asked again is listed once, by the request.
  const asked = new Set(d.requests.map((r) => r.userId));
  return {
    approved: { players: players("confirmed", "checked_in"), requests: [] },
    pending: { players: [], requests: requests("pending") },
    waitlist: { players: players("waitlist"), requests: [] },
    declined: { players: [], requests: requests("declined") },
    cantgo: { players: players("dropped").filter((p) => !p.userId || !asked.has(p.userId)), requests: requests("cant_go") },
  };
}

const count = (l: Lists[GuestFilter]) => l.players.length + l.requests.length;
export const defaultFilter = (lists: Lists): GuestFilter => (count(lists.pending) > 0 ? "pending" : "approved");

export function GuestFilters({ lists, filter, onFilter, find, onFind }: { lists: Lists; filter: GuestFilter; onFilter: (f: GuestFilter) => void; find: string; onFind: (v: string) => void }) {
  const total = ORDER.reduce((n, k) => n + count(lists[k]), 0);
  return (
    <div className="mb-2 space-y-3">
      {total > 8 && <Input type="search" aria-label="Find a player" placeholder="Find a player" value={find} onChange={(e) => onFind(e.target.value)} />}
      <div className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none]" role="group" aria-label="Show">
        {ORDER.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={k === filter}
            onClick={() => onFilter(k)}
            className={cls("inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold", k === filter ? "bg-navy text-white" : "bg-canvas text-navy hover:bg-line")}
          >
            <Icon name={LOOK[k].icon} /> {LOOK[k].label} <span className={cls("tabular", k === filter ? "text-white/75" : "text-muted")}>{count(lists[k])}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

interface Choice {
  label: string;
  icon: IconName;
  tone: string;
  current?: boolean;
  go?: () => void;
}

/** "Pending ▾": where they stand, and a tap to change it. */
function StatusPicker({ name, at, choices, busy, short = false }: { name: string; at: GuestFilter; choices: Choice[]; busy: boolean; short?: boolean }) {
  const [open, setOpen] = useState(false);
  const look = LOOK[at];
  return (
    <>
      <button
        type="button"
        aria-label={`${look.label}: change ${name}`}
        disabled={busy}
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-1 rounded-2xl border border-line-strong px-2.5 text-xs font-bold text-navy hover:bg-canvas disabled:opacity-60"
      >
        {busy ? <Spinner className="size-4" /> : <Icon name={look.icon} className={look.tone} />} {!short && look.label} <Icon name="down" className="text-muted" />
      </button>
      <Modal open={open} sheet onClose={() => setOpen(false)} title={name}>
        <div className="space-y-1">
          {choices.map((c) => (
            <button
              key={c.label}
              type="button"
              aria-pressed={!!c.current}
              onClick={() => {
                setOpen(false);
                if (!c.current) c.go?.();
              }}
              className={cls("flex min-h-13 w-full items-center gap-3 rounded-2xl px-4 text-left text-base font-bold text-navy", c.current ? "bg-canvas" : "hover:bg-canvas")}
            >
              <Icon name={c.icon} className={c.tone} /> <span className="flex-1">{c.label}</span> {c.current && <Icon name="check" />}
            </button>
          ))}
        </div>
      </Modal>
    </>
  );
}

const choice = (at: GuestFilter, current: GuestFilter, go?: () => void): Choice => ({ ...LOOK[at], current: at === current, go });
const REMOVE = { label: "Remove", icon: "trash" as IconName, tone: "text-rose-dark" };

/** The status of someone on the roster, before the night. */
export function GuestStatus({ d, p, run, busy }: { d: SessionDetail; p: PlayerRow; run: Run; busy: boolean }) {
  const at: GuestFilter = p.status === "waitlist" ? "waitlist" : "approved";
  const act = (action: string) => () => run(`p-${p.id}`, () => Api.playerAction(d.id, p.id, action));
  const choices = [
    choice("approved", at, act("promote")),
    choice("waitlist", at, act("waitlist")),
    ...(p.userId ? [choice("declined", at, act("decline"))] : []),
    choice("cantgo", at, act("cant_go")),
    { ...REMOVE, go: act("drop") },
  ];
  return <StatusPicker name={p.name} at={at} choices={choices} busy={busy} />;
}

/** People who asked: approve in one tap, or open the status for the rest. */
export function RequestRows({ d, rows, run, busyKey, spotsLeft }: { d: SessionDetail; rows: RequestRow[]; run: Run; busyKey: string | null; spotsLeft: number }) {
  const pending = rows.filter((r) => r.status === "pending");
  // Someone who hasn't tapped their WhatsApp link is approved by name, never along with everyone.
  const ready = pending.filter((r) => r.whatsapp == null || r.whatsapp === "confirmed");
  const answer = (r: RequestRow, action: RequestAction) => () => run(`r-${r.id}`, () => Api.answerRequests(d.id, [r.id], action));
  const approveAll = async () => {
    const over = ready.length - Math.max(0, spotsLeft);
    const yes = await ask({
      title: `Approve ${ready.length === pending.length ? "all " : ""}${ready.length}?`,
      body: over > 0 ? `There's room for ${Math.max(0, spotsLeft)}. The other ${over} go on the waitlist, in the order they asked. Everyone hears about it right away.` : "Everyone hears about it right away.",
      yes: `Approve ${ready.length}`,
    });
    if (yes) run("r-all", () => Api.answerRequests(d.id, ready.map((r) => r.id), "approve"));
  };
  return (
    <>
      {pending.length > 0 && spotsLeft <= 0 && <p className="mb-1 text-sm font-semibold text-amber-dark">The night is full. Anyone you approve goes on the waitlist, and in when a spot opens.</p>}
      <ul className="divide-y divide-line" data-testid="requests">
        {rows.map((r) => {
          const at: GuestFilter = r.status === "cant_go" ? "cantgo" : r.status;
          const busy = busyKey === `r-${r.id}` || busyKey === "r-all";
          return (
            <li key={r.id} className="flex items-center gap-2.5 py-2.5">
              <Avatar name={r.name} photo={r.photo} size="sm" />
              <GenderMark gender={r.gender} name={r.name} />
              <span className="min-w-0 flex-1">
                <PlayerLink page={r.page} className="block break-words font-bold leading-snug text-navy">
                  {r.name}
                </PlayerLink>
                <span className="block text-xs text-muted">{[levelMeta(r.level)?.label, nightsText(r.nights)].filter(Boolean).join(" · ")}</span>
                {at === "pending" && r.whatsapp && (
                  <span className={cls("block text-xs font-semibold", r.whatsapp === "confirmed" ? "text-mint-dark" : "text-amber-dark")}>
                    {r.whatsapp === "confirmed" ? "WhatsApp confirmed" : "WhatsApp unconfirmed"}
                  </span>
                )}
              </span>
              {at === "pending" && (
                <button
                  type="button"
                  aria-label={`Approve ${r.name}`}
                  title="Approve"
                  disabled={busy}
                  onClick={answer(r, "approve")}
                  className="flex size-11 shrink-0 items-center justify-center rounded-full bg-royal text-white hover:bg-royal-dark disabled:opacity-50"
                >
                  <Icon name="check" />
                </button>
              )}
              <StatusPicker
                name={r.name}
                at={at}
                busy={busy}
                // Next to the approve button there's no room for the word, and the filter above says it.
                short={at === "pending"}
                choices={[
                  choice("pending", at, answer(r, "pending")),
                  choice("approved", at, answer(r, "approve")),
                  choice("waitlist", at, answer(r, "waitlist")),
                  choice("declined", at, answer(r, "decline")),
                  choice("cantgo", at, answer(r, "cant_go")),
                  { ...REMOVE, go: answer(r, "remove") },
                ]}
              />
            </li>
          );
        })}
      </ul>
      {ready.length > 1 && (
        <Button className="mt-2 w-full" variant="secondary" busy={busyKey === "r-all"} onClick={approveAll}>
          {ready.length === pending.length ? `Approve all ${ready.length}` : `Approve the ${ready.length} who confirmed`}
        </Button>
      )}
    </>
  );
}

/** While the game is on: only there when someone is waiting to be let in. */
export function RequestsCard({ d, run, busyKey }: { d: SessionDetail; run: Run; busyKey: string | null }) {
  const rows = d.requests.filter((r) => r.status === "pending");
  if (rows.length === 0) return null;
  const inCount = d.players.filter((p) => p.status === "confirmed" || p.status === "checked_in").length;
  return (
    <Card className="border-royal/30">
      <SectionHeader title="Asking to join" />
      <RequestRows d={d} rows={rows} run={run} busyKey={busyKey} spotsLeft={d.maxPlayers - inCount} />
    </Card>
  );
}
