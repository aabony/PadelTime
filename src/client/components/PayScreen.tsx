import { useState } from "react";
import { Api } from "../lib/api";
import { formatPhone } from "../../shared/phone";
import { PAY_METHOD_LABEL, cashAppLink, hasPayout, money, venmoLink } from "../../shared/payments";
import type { MyPayment, PayMethod } from "../../shared/payments";
import type { SessionDetail } from "../../shared/types";
import { Button, Card, cls } from "./ui";

type Run = (key: string, fn: () => Promise<unknown>) => Promise<void>;

function Copy({ text, label, className }: { text: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          window.prompt("Copy this:", text);
        }
      }}
      className={cls("h-11 shrink-0 rounded-full px-4 text-sm font-bold", className)}
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

/** Amount, code and the ways to pay. `method` is remembered so "I've sent it" can say how. */
function PayCard({ p, setMethod }: { p: MyPayment; setMethod: (m: PayMethod) => void }) {
  const { venmo, cashapp, zelle, zelleName } = p.payout;
  const [zelleOpen, setZelleOpen] = useState(false);
  const button = "flex h-[52px] w-full items-center justify-center rounded-full text-base font-bold text-white";
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black text-navy">To pay</h2>
        <span className="tabular text-3xl font-black text-navy">{money(p.amountCents)}</span>
      </div>
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-lime-soft px-3.5 py-3">
        <div>
          <p className="text-xs text-ink">Put this code in the note</p>
          <p className="text-2xl font-black tracking-wider text-navy">{p.code}</p>
        </div>
        <Copy text={p.code} label="Copy the code" className="bg-white text-navy" />
      </div>
      {venmo && (
        <div>
          <a href={venmoLink(venmo, p.amountCents, p.code)} target="_blank" rel="noreferrer" onClick={() => setMethod("venmo")} className={cls(button, "bg-[#0070d8]")}>
            Pay with Venmo
          </a>
          <p className="mt-1.5 text-center text-xs text-muted">Amount and code are filled in for you · @{venmo}</p>
        </div>
      )}
      {zelle && (
        <div>
          {/* Zelle has no link: it lives in each bank's app. The button copies who to pay and says what to do next. */}
          <button
            type="button"
            aria-expanded={zelleOpen}
            onClick={() => {
              setMethod("zelle");
              setZelleOpen(!zelleOpen);
              if (!zelleOpen) navigator.clipboard?.writeText(zelle).catch(() => {});
            }}
            className={cls(button, "bg-[#6d1ed4]")}
          >
            Pay with Zelle
          </button>
          {zelleOpen && (
            <div className="mt-3 rounded-2xl bg-canvas p-3.5">
              <p className="text-sm text-ink">
                Open your bank's app, choose Zelle, and send {money(p.amountCents)} to this {zelle.includes("@") ? "email" : "number"}. Put the code{" "}
                <b className="whitespace-nowrap text-navy">{p.code}</b> in the memo.
              </p>
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="break-all text-sm font-bold text-navy">{zelle.startsWith("+") ? formatPhone(zelle) : zelle}</p>
                  {zelleName && <p className="text-xs text-muted">{zelleName}</p>}
                </div>
                <Copy text={zelle} label="Copy the Zelle address" className="bg-royal-soft text-royal" />
              </div>
            </div>
          )}
        </div>
      )}
      {cashapp && (
        <div className="border-t border-line pt-4">
          <a
            href={cashAppLink(cashapp, p.amountCents)}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              setMethod("cashapp");
              // Cash App links can't carry the note, so have the code ready to paste.
              navigator.clipboard?.writeText(p.code).catch(() => {});
            }}
            className={"flex h-11 w-full items-center justify-center rounded-full border border-line-strong text-sm font-bold text-navy"}
          >
            Pay with Cash App
          </a>
          <p className="mt-1.5 text-center text-xs text-muted">Amount is filled in. Paste the code in the note · ${cashapp}</p>
        </div>
      )}
      {!hasPayout(p.payout) && <p className="text-sm text-muted">Ask {p.organizerName} where to send it.</p>}
    </Card>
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
    <div className="space-y-4 pb-28">
      <p className="px-1 text-xl font-black text-navy">You're in. Pay to open the session.</p>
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
            I've sent it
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
              I've sent it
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
            {paid ? `${money(p.amountCents)} confirmed by ${p.organizerName}` : `${money(p.amountCents)}${by} · code ${p.code}`}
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
