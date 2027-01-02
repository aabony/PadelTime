import { useState } from "react";
import { Link } from "react-router-dom";
import { Api, usePoll } from "../lib/api";
import { PAY_METHOD_LABEL, money } from "../../shared/payments";
import type { PaymentRow, PaymentStatus } from "../../shared/payments";
import type { SessionDetail } from "../../shared/types";
import { Badge, Card, ErrorNote, SectionHeader } from "./ui";

const LOOK: Record<PaymentStatus, { label: string; tone: "rose" | "amber" | "emerald" | "zinc" }> = {
  unpaid: { label: "Not paid", tone: "rose" },
  sent: { label: "Sent", tone: "amber" },
  confirmed: { label: "Paid", tone: "emerald" },
  free: { label: "Free", tone: "zinc" },
  refunded: { label: "Refunded", tone: "zinc" },
};

/** What going one step back means for each status. */
const STEP_BACK: Partial<Record<PaymentStatus, string>> = { sent: "Didn't arrive", confirmed: "Undo", refunded: "Undo" };

const total = (rows: PaymentRow[], status: PaymentStatus) => rows.filter((r) => r.status === status).reduce((n, r) => n + r.amountCents, 0);

/** The status and the button beside it are the same size. */
const PILL = "w-[4.75rem] shrink-0 justify-center";

/** Looks as small as the status beside it, but the tappable area is a full 44px tall. */
function RowButton({ label, name, busy, onClick }: { label: string; name: string; busy: boolean; onClick: () => void }) {
  return (
    <button type="button" aria-label={`${label}: ${name}`} disabled={busy} onClick={onClick} className="group flex min-h-11 shrink-0 items-center disabled:opacity-50">
      <span className={`inline-flex items-center rounded-full bg-royal py-0.5 text-xs font-bold text-white group-active:bg-royal-dark ${PILL}`}>{label}</span>
    </button>
  );
}

/** Organizer only: who has paid for this night, what's waiting to be checked, and a nudge for the rest. */
export function PaymentsCard({ d }: { d: SessionDetail }) {
  const { data, error, reload } = usePoll(() => Api.payments(d.id), 8000, [d.id, d.players.length, d.priceCents, d.priceWomenCents]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [askAgain, setAskAgain] = useState(false);

  if (!data) return error ? <ErrorNote message={error} /> : null;

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setProblem(null);
    setNote(null);
    try {
      await fn();
      reload();
      return true;
    } catch (e) {
      setProblem((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  // By name, because that's how a payment in Venmo or the bank is matched to its row.
  const rows = [...data.payments].sort((a, b) => a.name.localeCompare(b.name));
  const here = rows.filter((r) => !r.left);
  const left = rows.filter((r) => r.left);
  // What needs a look comes first: money said to be on its way, then who hasn't paid.
  const open = [...here.filter((r) => r.status === "sent"), ...here.filter((r) => r.status === "unpaid")];
  const settled = here.filter((r) => r.status === "confirmed" || r.status === "free");
  const unpaid = here.filter((r) => r.status === "unpaid").length;

  const remind = (again: boolean) =>
    act("remind", async () => {
      const r = await Api.remindPayments(d.id, again);
      setNote([`Sent to ${r.sent} player${r.sent === 1 ? "" : "s"}`, r.failed.length ? `couldn't send to ${r.failed.map((f) => f.name).join(", ")}` : ""].filter(Boolean).join(" · "));
      setAskAgain(false);
    });

  const list = (rows: PaymentRow[]) => (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.id} className="flex min-h-16 items-center gap-2 py-2">
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold text-navy">{r.name}</p>
            <p className="truncate text-xs text-muted">
              {r.status === "free" ? "Plays free" : [money(r.amountCents), r.method && PAY_METHOD_LABEL[r.method]].filter(Boolean).join(" · ")}
            </p>
            {r.status !== "free" && <p className="break-words text-xs text-muted">{r.note}</p>}
            {/* Small on purpose: only for a mistap, or money that never arrived. */}
            {STEP_BACK[r.status] && (
              <button type="button" className="-my-1 min-h-9 text-xs font-bold text-royal disabled:opacity-50" aria-label={`${STEP_BACK[r.status]}: ${r.name}`} disabled={busy === r.id} onClick={() => act(r.id, () => Api.paymentAction(d.id, r.id, "undo"))}>
                {STEP_BACK[r.status]}
              </button>
            )}
          </div>
          <Badge tone={LOOK[r.status].tone} className={PILL}>{LOOK[r.status].label}</Badge>
          {(r.status === "sent" || r.status === "unpaid") && (
            <RowButton label="Received" name={r.name} busy={busy === r.id} onClick={() => act(r.id, () => Api.paymentAction(d.id, r.id, "confirm"))} />
          )}
          {r.left && r.status === "confirmed" && (
            <RowButton label="Refunded" name={r.name} busy={busy === r.id} onClick={() => act(r.id, () => Api.paymentAction(d.id, r.id, "refund"))} />
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <Card className="space-y-4">
      <SectionHeader title="Payments" />
      {!data.payoutReady && (
        <div className="rounded-2xl bg-amber-soft p-3 text-sm">
          <p className="font-semibold text-amber-dark">Players can't see where to send the money yet.</p>
          {data.payoutMine ? (
            <Link to={`/app/payout?next=${encodeURIComponent(`/app/sessions/${d.id}`)}`} className="mt-1 inline-flex min-h-11 items-center font-bold text-royal">
              Add your Venmo or Zelle
            </Link>
          ) : (
            <p className="mt-1 text-xs text-muted">Whoever created this night needs to add their Venmo or Zelle.</p>
          )}
        </div>
      )}
      <div className="rounded-2xl bg-navy p-4 text-white">
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["paid", total(data.payments, "confirmed"), "text-lime"],
              ["sent, to check", total(data.payments, "sent"), ""],
              ["not paid", total(here, "unpaid"), ""],
            ] as const
          ).map(([label, cents, tone]) => (
            <div key={label}>
              <p className={`tabular text-2xl font-black ${tone}`}>{money(cents)}</p>
              <p className="text-xs text-white/75">{label}</p>
            </div>
          ))}
        </div>
        {data.whatsapp && unpaid > 0 && data.toRemind + data.reminded > 0 && (
          <button
            type="button"
            disabled={busy === "remind"}
            onClick={() => (data.toRemind > 0 ? remind(false) : askAgain ? remind(true) : setAskAgain(true))}
            className="mt-4 min-h-11 w-full rounded-full bg-lime px-4 py-2 text-sm font-bold text-navy disabled:opacity-50"
          >
            {data.toRemind > 0
              ? `Remind ${data.toRemind} who haven't paid`
              : askAgain
                ? "Tap again to send another reminder"
                : `Reminded ${data.reminded}. Remind again?`}
          </button>
        )}
      </div>
      {note && <p className="text-sm font-semibold text-mint-dark">{note}</p>}
      {data.whatsapp && data.noPhone.length > 0 && <p className="text-xs text-muted">No phone or email, so no reminder: {data.noPhone.join(", ")}</p>}
      {data.off.length > 0 && <p className="text-xs text-muted">Switched payment messages off: {data.off.join(", ")}</p>}
      <ErrorNote message={problem} />

      {here.length === 0 && <p className="text-sm text-muted">Players show up here once they join.</p>}
      {open.length > 0 && list(open)}
      {settled.length > 0 && (
        <div>
          <button type="button" className="min-h-11 text-sm font-bold text-royal" aria-expanded={showPaid} onClick={() => setShowPaid(!showPaid)}>
            {showPaid ? "Hide" : "Show"} {settled.length} settled
          </button>
          {showPaid && list(settled)}
        </div>
      )}
      {left.length > 0 && (
        <div className="border-t border-line pt-3">
          <p className="text-sm font-bold text-navy">Not playing any more</p>
          {list(left)}
        </div>
      )}
    </Card>
  );
}
