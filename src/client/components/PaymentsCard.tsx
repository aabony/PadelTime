import { useState } from "react";
import { Link } from "react-router-dom";
import { Api, usePoll } from "../lib/api";
import { PAY_METHOD_LABEL, money } from "../../shared/payments";
import type { PaymentRow, PaymentStatus } from "../../shared/payments";
import type { SessionDetail } from "../../shared/types";
import { MoneyInput } from "./PriceFields";
import { Badge, Button, Card, ErrorNote, Modal, SectionHeader } from "./ui";

const LOOK: Record<PaymentStatus, { label: string; tone: "rose" | "amber" | "emerald" | "zinc" }> = {
  unpaid: { label: "Not paid", tone: "rose" },
  sent: { label: "Sent", tone: "amber" },
  confirmed: { label: "Paid", tone: "emerald" },
  free: { label: "Free", tone: "zinc" },
  refunded: { label: "Refunded", tone: "zinc" },
};

const total = (rows: PaymentRow[], status: PaymentStatus) => rows.filter((r) => r.status === status).reduce((n, r) => n + r.amountCents, 0);

/** Organizer only: who has paid for this night, what's waiting to be checked, and a nudge for the rest. */
export function PaymentsCard({ d }: { d: SessionDetail }) {
  const { data, error, reload } = usePoll(() => Api.payments(d.id), 8000, [d.id, d.players.length, d.priceCents, d.priceWomenCents, d.priceNewbieCents]);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [showPaid, setShowPaid] = useState(false);
  const [askAgain, setAskAgain] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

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
  const chosen = data.payments.find((r) => r.id === editing);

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
          <button type="button" className="min-h-11 min-w-0 flex-1 text-left" onClick={() => setEditing(r.id)}>
            <span className="block truncate font-bold text-navy">{r.name}</span>
            <span className="block truncate text-xs text-muted">
              {r.status === "free" ? "Plays free" : [money(r.amountCents), r.method && PAY_METHOD_LABEL[r.method]].filter(Boolean).join(" · ")}
            </span>
          </button>
          <Badge tone={LOOK[r.status].tone}>{LOOK[r.status].label}</Badge>
          {(r.status === "sent" || r.status === "unpaid") && (
            <Button variant="secondary" size="sm" className="h-11" aria-label={`Got it from ${r.name}`} busy={busy === r.id} onClick={() => act(r.id, () => Api.paymentAction(d.id, r.id, "confirm"))}>
              Got it
            </Button>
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
              Add your Venmo, Cash App or Zelle
            </Link>
          ) : (
            <p className="mt-1 text-xs text-muted">Whoever created this night needs to add their Venmo, Cash App or Zelle.</p>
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
      {data.whatsapp && data.noPhone.length > 0 && <p className="text-xs text-muted">No phone number, so no reminder: {data.noPhone.join(", ")}</p>}
      <ErrorNote message={problem} />

      {here.length > 0 && (
        <p className="text-sm text-muted">
          Payments come with the note <b className="whitespace-nowrap text-navy">{data.note}</b>. Match each one by name and amount.
        </p>
      )}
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

      {chosen && (
        <PaymentDialog
          key={chosen.id}
          p={chosen}
          busy={busy === chosen.id}
          onClose={() => setEditing(null)}
          onAct={async (action, cents) => {
            if (await act(chosen.id, () => Api.paymentAction(d.id, chosen.id, action, cents))) setEditing(null);
          }}
          problem={problem}
        />
      )}
    </Card>
  );
}

const UNDO: Partial<Record<PaymentStatus, string>> = {
  sent: "They haven't paid",
  confirmed: "Undo “Paid”",
  refunded: "Undo the refund",
};

function PaymentDialog({
  p,
  busy,
  onClose,
  onAct,
  problem,
}: {
  p: PaymentRow;
  busy: boolean;
  onClose: () => void;
  onAct: (action: "confirm" | "undo" | "refund" | "price", cents?: number | null) => void;
  problem: string | null;
}) {
  const [cents, setCents] = useState<number | null>(p.amountCents);
  const pricing = p.status === "unpaid" || p.status === "free";
  return (
    <Modal open sheet onClose={onClose} title={p.name}>
      <div className="space-y-3">
        <p className="text-sm text-muted">
          {LOOK[p.status].label}
          {p.status !== "free" && ` · ${money(p.amountCents)}`}
        </p>
        {pricing && (
          <>
            <div className="flex items-center gap-2">
              <span className="flex-1 text-sm font-bold text-navy">Their price</span>
              <MoneyInput label="Their price" cents={p.amountCents} onChange={setCents} className="w-28" />
              <Button size="sm" className="h-11" busy={busy} disabled={cents == null || cents === p.amountCents} onClick={() => onAct("price", cents)}>
                Save
              </Button>
            </div>
            {p.status === "unpaid" && (
              <Button variant="secondary" className="w-full" busy={busy} onClick={() => onAct("price", 0)}>
                Let them play free
              </Button>
            )}
            {p.custom && (
              <Button variant="ghost" className="w-full" busy={busy} onClick={() => onAct("price", null)}>
                Back to the night's price
              </Button>
            )}
          </>
        )}
        {p.left && p.status === "sent" && (
          <Button className="w-full" busy={busy} onClick={() => onAct("confirm")}>
            Got it
          </Button>
        )}
        {p.left && (p.status === "sent" || p.status === "confirmed") && (
          <Button variant="secondary" className="w-full" busy={busy} onClick={() => onAct("refund")}>
            I've refunded them
          </Button>
        )}
        {UNDO[p.status] && (
          <Button variant="ghost" className="w-full" busy={busy} onClick={() => onAct("undo")}>
            {UNDO[p.status]}
          </Button>
        )}
        <ErrorNote message={problem} />
      </div>
    </Modal>
  );
}
