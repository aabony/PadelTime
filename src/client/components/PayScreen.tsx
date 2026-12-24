import { useState } from "react";
import { Api } from "../lib/api";
import { formatPhone } from "../../shared/phone";
import { PAY_METHOD_LABEL, cashAppLink, hasPayout, money, venmoLink } from "../../shared/payments";
import type { MyPayment, PayMethod } from "../../shared/payments";
import type { SessionDetail } from "../../shared/types";
import { Button, Card, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

/** One line of the payment details. What a player pastes into their bank or Venmo is a box they tap to copy; the rest is plain text. */
function Detail({ label, value, copy }: { label: string; value: string; copy?: string }) {
  const [copied, setCopied] = useState(false);
  if (!copy) {
    return (
      <div className="flex min-h-9 items-center gap-2 pr-3.5">
        <span className="w-[82px] shrink-0 text-xs text-muted">{label}</span>
        <span className="min-w-0 break-words text-[15px] font-bold text-navy">{value}</span>
      </div>
    );
  }
  return (
    <button
      type="button"
      aria-label={`Copy the ${label.toLowerCase()}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(copy);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy this:", copy);
        }
      }}
      className="flex w-full items-center gap-2 text-left"
    >
      <span className="w-[82px] shrink-0 whitespace-nowrap text-xs text-muted">{label}</span>
      <span
        className={cls(
          "flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border px-2.5 transition-colors",
          copied ? "border-go-dark bg-mint-soft" : "border-dashed border-royal/50 bg-royal-soft",
        )}
      >
        <span className="min-w-0 break-words text-sm font-bold leading-snug tracking-tight text-navy">{value}</span>
        <span className={cls("shrink-0 text-xs font-bold", copied ? "text-mint-dark" : "text-royal")} role="status">
          {copied ? "Copied" : "Copy"}
        </span>
      </span>
    </button>
  );
}

/** Who to pay, how much and the memo in one card, then the ways to pay. `method` is remembered so the confirm button can say how. */
function PayCard({ p, setMethod }: { p: MyPayment; setMethod: (m: PayMethod) => void }) {
  const { venmo, cashapp, zelleEmail, zellePhone, zelleName } = p.payout;
  const zelle = zellePhone ?? zelleEmail;
  const [zelleOpen, setZelleOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const button = "flex h-[52px] w-full items-center justify-center whitespace-nowrap rounded-full text-base font-bold text-white";
  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-black text-navy">Payment Details</h2>
          <span className="tabular text-3xl font-black text-navy">{money(p.amountCents)}</span>
        </div>
        <div className="mt-2 space-y-1.5">
          {zelleName && <Detail label="Name" value={zelleName} />}
          {zelleEmail && <Detail label="Email" value={zelleEmail} copy={zelleEmail} />}
          {zellePhone && <Detail label="Phone number" value={formatPhone(zellePhone)} copy={zellePhone} />}
          <Detail label="Memo" value={p.note} copy={p.note} />
        </div>
        {!hasPayout(p.payout) && <p className="mt-2 text-sm text-muted">Ask {p.organizerName} where to send it.</p>}
      </Card>
      {(venmo || zelle) && (
        <div>
          <div className="flex gap-2.5">
            {venmo && (
              <a href={venmoLink(venmo, p.amountCents, p.note)} target="_blank" rel="noreferrer" onClick={() => setMethod("venmo")} className={cls(button, "bg-[#0070d8]")}>
                Pay with Venmo
              </a>
            )}
            {/* Zelle has no link: it lives in each bank's app. The button copies who to pay and says what to do next. */}
            {zelle && (
              <button
                type="button"
                onClick={async () => {
                  setMethod("zelle");
                  setZelleOpen(true);
                  setCopied(await navigator.clipboard.writeText(zelle).then(() => true, () => false));
                }}
                className={cls(button, "bg-[#6d1ed4]")}
              >
                Pay with Zelle
              </button>
            )}
          </div>
          {zelleOpen ? (
            // Plain text, not a box: this is what to do, not something to copy.
            <p className="mt-2 px-1 text-center text-sm text-ink" role="status">
              {copied && <b className="block text-mint-dark">{zellePhone ? "Phone number" : "Email"} copied</b>}
              Open your bank's app and send {money(p.amountCents)} with Zelle.
            </p>
          ) : (
            venmo && <p className="mt-2 text-center text-xs text-muted">Venmo opens with the amount and memo filled in · @{venmo}</p>
          )}
        </div>
      )}
      {cashapp && (
        <div>
          <a
            href={cashAppLink(cashapp, p.amountCents)}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              setMethod("cashapp");
              // Cash App links can't carry the memo, so have it ready to paste.
              navigator.clipboard?.writeText(p.note).catch(() => {});
            }}
            className="flex h-11 w-full items-center justify-center rounded-full border border-line-strong bg-white text-sm font-bold text-navy"
          >
            Pay with Cash App
          </a>
          <p className="mt-1.5 text-center text-xs text-muted">Amount is filled in. Paste the memo · ${cashapp}</p>
        </div>
      )}
    </div>
  );
}

function usePay(d: SessionDetail, run: Run) {
  // Kept for the tab, because paying means leaving the page and coming back.
  const key = `pay-method:${d.id}`;
  const [method, set] = useState<PayMethod | null>(() => sessionStorage.getItem(key) as PayMethod | null);
  const setMethod = (m: PayMethod) => {
    sessionStorage.setItem(key, m);
    set(m);
  };
  return { setMethod, send: () => run("pay-sent", () => Api.markPayment(d.id, true, method)) };
}

/** The player owes money and the game hasn't started: this is their whole page until they've sent it. */
export function PayScreen({ d, p, run, busyKey }: { d: SessionDetail; p: MyPayment; run: Run; busyKey: string | null }) {
  const { setMethod, send } = usePay(d, run);
  return (
    <div className="space-y-3 pb-28">
      <p className="px-1 text-lg font-black text-navy">You're in. Pay to open the session.</p>
      <PayCard p={p} setMethod={setMethod} />
      <div className="text-center">
        <Button variant="subtle" size="sm" busy={busyKey === "leave"} onClick={() => run("leave", () => Api.leave(d.id))}>
          Can't make it
        </Button>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto max-w-3xl">
          <p className="mb-2 text-center text-xs text-muted">Paid? Tell {p.organizerName} so you can open the session.</p>
          <Button className="w-full" size="lg" busy={busyKey === "pay-sent"} onClick={send}>
            Confirm Payment 💸
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Where the player's payment stands. Once the game is on it never gets in the way: unpaid is just a card. */
export function MyPaymentCard({ d, p, run, busyKey }: { d: SessionDetail; p: MyPayment; run: Run; busyKey: string | null }) {
  const { setMethod, send } = usePay(d, run);
  const [open, setOpen] = useState(false);
  if (p.status === "free" || p.status === "refunded") return null;
  if (p.status === "unpaid") {
    return (
      <div className="space-y-3">
        <Card className="flex items-center justify-between gap-3">
          <div>
            <p className="font-black text-navy">You haven't paid yet</p>
            <p className="text-sm text-muted">{money(p.amountCents)} for tonight</p>
          </div>
          <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? "Close" : `Pay ${money(p.amountCents)}`}
          </Button>
        </Card>
        {open && (
          <>
            <PayCard p={p} setMethod={setMethod} />
            <Button className="w-full" size="lg" busy={busyKey === "pay-sent"} onClick={send}>
              Confirm Payment 💸
            </Button>
          </>
        )}
      </div>
    );
  }
  const paid = p.status === "confirmed";
  const by = p.method ? ` by ${PAY_METHOD_LABEL[p.method]}` : "";
  return (
    <Card>
      <div className="flex items-center gap-3">
        <span className={cls("flex size-10 shrink-0 items-center justify-center rounded-full text-white", paid ? "bg-go-dark" : "bg-amber-dark")} aria-hidden>
          <svg className="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12l5 5L20 7" />
          </svg>
        </span>
        <div>
          <p className="text-lg font-black text-navy">{paid ? "Paid" : "Payment sent"}</p>
          <p className="text-sm text-muted">
            {paid ? `${money(p.amountCents)} confirmed by ${p.organizerName}` : `${money(p.amountCents)}${by}`}
          </p>
        </div>
      </div>
      {!paid && (
        <>
          <p className="mt-3 text-sm text-muted">{p.organizerName} will confirm when the money arrives.</p>
          <button
            type="button"
            className="mt-1 min-h-11 text-sm font-bold text-royal disabled:opacity-50"
            disabled={busyKey === "pay-unsent"}
            onClick={() => run("pay-unsent", () => Api.markPayment(d.id, false))}
          >
            I haven't paid yet
          </button>
        </>
      )}
    </Card>
  );
}
