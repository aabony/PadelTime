import { useState } from "react";
import { Api } from "../lib/api";
import { formatPhone } from "../../shared/phone";
import { PAY_METHOD_LABEL, money, parsePayMethod, venmoLink, zelleLink } from "../../shared/payments";
import type { MyPayment, PayMethod, PayoutDetails } from "../../shared/payments";
import type { SessionDetail } from "../../shared/types";
import { ZelleCode } from "./ZelleCode";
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

/** The ways this organizer takes money, in the order they're offered. */
const waysToPay = (p: PayoutDetails): PayMethod[] => [...(p.venmo ? (["venmo"] as const) : []), ...(p.zelleEmail || p.zellePhone ? (["zelle"] as const) : [])];

/** Venmo's own wordmark, in its own blue and unaltered, as its brand rules ask. Zelle's logo needs a license, so its name is plain text. */
function MethodMark({ method }: { method: PayMethod }) {
  return (
    <span className="flex h-10 items-center rounded-xl border border-line bg-white px-3.5">
      {method === "venmo" ? (
        <svg role="img" aria-label="Venmo" viewBox="0 9.7 24 4.65" className="h-[15px]" fill="#008CFF">
          <path d="M21.772 13.119c-.267 0-.381-.251-.38-.655 0-.533.121-1.575.712-1.575.267 0 .357.243.357.598 0 .533-.13 1.632-.689 1.632Zm.502-3.377c-1.677 0-2.405 1.285-2.405 2.658 0 1.042.421 1.874 1.693 1.874 1.717 0 2.438-1.406 2.438-2.763 0-1.025-.462-1.769-1.726-1.769Zm-3.833 0c-.558 0-.964.17-1.393.477-.154-.275-.462-.477-.932-.477-.542 0-.947.219-1.247.437l-.04-.364H13.54l-.688 4.354h1.506l.479-3.053c.129-.065.323-.154.518-.154.145 0 .267.049.267.267 0 .056-.016.145-.024.218l-.429 2.722h1.498l.478-3.053c.138-.073.324-.154.51-.154.146 0 .268.049.268.267 0 .056-.017.145-.025.218l-.429 2.722h1.499l.461-2.908c.025-.153.049-.388.049-.549 0-.582-.267-.97-1.037-.97Zm-6.871 0c-.575 0-.98.219-1.287.421l-.017-.348H8.962l-.689 4.354H9.78l.478-3.053c.13-.065.324-.154.518-.154.147 0 .268.049.268.242 0 .081-.024.227-.032.299l-.422 2.666h1.499l.462-2.908c.024-.153.049-.388.049-.549 0-.582-.268-.97-1.03-.97Zm-5.631 1.834c.041-.485.413-.824.697-.824.162 0 .299.097.299.291 0 .404-.713.533-.996.533Zm.843-1.834c-1.604 0-2.382 1.39-2.382 2.698 0 1.01.478 1.817 1.814 1.817.527 0 1.07-.113 1.418-.282l.186-1.26c-.494.25-.874.347-1.271.347-.365 0-.64-.194-.64-.687.826-.008 2.252-.347 2.252-1.453 0-.687-.494-1.18-1.377-1.18Zm-4.239.267c.089.186.146.412.146.743 0 .606-.429 1.494-.777 2.06l-.373-2.989L0 9.969l.705 4.2h1.757c.77-1.01 1.718-2.448 1.718-3.554 0-.347-.073-.622-.235-.889l-1.402.283Z" />
        </svg>
      ) : (
        <span className="text-[15px] font-bold text-navy">Zelle®</span>
      )}
    </span>
  );
}

/** One card, one way to pay at a time: pick it, tap one button to go and pay, and see only its details. */
function PayCard({ p, method, setMethod }: { p: MyPayment; method: PayMethod | null; setMethod: (m: PayMethod) => void }) {
  const { venmo, zelleEmail, zellePhone, zelleName } = p.payout;
  const ways = waysToPay(p.payout);
  const zelle = zelleLink(p.payout);
  // Set once the Zelle button is tapped, when the browser let the memo be copied.
  const [memoCopied, setMemoCopied] = useState(false);
  const button = "mt-3 flex h-[52px] w-full items-center justify-center rounded-full text-base font-bold text-white";
  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-black text-navy">Payment Details</h2>
        <span className="tabular text-3xl font-black text-navy">{money(p.amountCents)}</span>
      </div>
      {!method ? (
        <p className="mt-2 text-sm text-muted">Ask {p.organizerName} where to send it.</p>
      ) : (
        <>
          <div className="mt-3 flex items-center gap-2">
            <span className="w-[82px] shrink-0 text-xs text-muted">We receive</span>
            {ways.map((m) => (
              <MethodMark key={m} method={m} />
            ))}
          </div>
          {ways.length > 1 && (
            <label className="mt-2 flex items-center gap-2">
              <span className="w-[82px] shrink-0 text-xs text-muted">Pay with</span>
              <span className="relative min-w-0 flex-1">
                <select
                  value={method}
                  onChange={(e) => setMethod(e.target.value as PayMethod)}
                  className="h-12 w-full appearance-none rounded-xl border border-line-strong bg-white pl-3.5 pr-10 text-base font-bold text-navy"
                >
                  {ways.map((m) => (
                    <option key={m} value={m}>
                      {PAY_METHOD_LABEL[m]}
                    </option>
                  ))}
                </select>
                <svg className="pointer-events-none absolute right-3.5 top-1/2 size-4 -translate-y-1/2 text-navy" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M6 9l6 6 6-6" />
                </svg>
              </span>
            </label>
          )}
          {method === "venmo" && venmo && (
            <>
              <a href={venmoLink(venmo, p.amountCents, p.note)} target="_blank" rel="noreferrer" className={cls(button, "bg-[#0070d8]")}>
                Pay Venmo here
              </a>
              <p className="mt-2 text-center text-xs text-muted">Venmo opens with the amount and memo filled in.</p>
            </>
          )}
          {/* The link can't carry the amount or memo, so the memo is copied on the way out, ready to paste. */}
          {method === "zelle" && zelle && (
            <>
              <a
                href={zelle}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  navigator.clipboard?.writeText(p.note).then(
                    () => setMemoCopied(true),
                    () => {},
                  );
                }}
                className={cls(button, "bg-[#6d1ed4]")}
              >
                Pay Zelle here
              </a>
              <p className="mt-2 text-center text-xs text-muted" role="status">
                {memoCopied && <b className="block text-sm text-mint-dark">Memo copied</b>}
                Pick your bank and its app opens. Enter {money(p.amountCents)} and paste the memo.
              </p>
            </>
          )}
          <div className="mt-4 space-y-1.5 border-t border-line pt-3">
            {method === "venmo" && venmo && <Detail label="Venmo" value={`@${venmo}`} copy={venmo} />}
            {method === "zelle" && (
              <>
                {zelleName && <Detail label="Name" value={zelleName} />}
                {zelleEmail && <Detail label="Email" value={zelleEmail} copy={zelleEmail} />}
                {zellePhone && <Detail label="Phone number" value={formatPhone(zellePhone)} copy={zellePhone} />}
              </>
            )}
            <Detail label="Memo" value={p.note} copy={p.note} />
          </div>
          {method === "zelle" && zelle && (
            <div className="mt-4 flex items-center gap-3 border-t border-line pt-4">
              <ZelleCode link={zelle} className="size-44 shrink-0" />
              <p className="text-sm text-muted">
                <b className="block text-navy">On a computer?</b>
                Scan this with your phone's camera to pay with Zelle®.
              </p>
            </div>
          )}
        </>
      )}
    </Card>
  );
}

function usePay(d: SessionDetail, p: MyPayment, run: Run) {
  // Kept for the tab, because paying means leaving the page and coming back.
  const key = `pay-method:${d.id}`;
  const [picked, setPicked] = useState<PayMethod | null>(() => parsePayMethod(sessionStorage.getItem(key)));
  const ways = waysToPay(p.payout);
  const method = picked && ways.includes(picked) ? picked : (ways[0] ?? null);
  const setMethod = (m: PayMethod) => {
    sessionStorage.setItem(key, m);
    setPicked(m);
  };
  return { method, setMethod, send: () => run("pay-sent", () => Api.markPayment(d.id, true, method)) };
}

/** The player owes money and the game hasn't started: this is their whole page until they've sent it. */
export function PayScreen({ d, p, run, busyKey }: { d: SessionDetail; p: MyPayment; run: Run; busyKey: string | null }) {
  const { method, setMethod, send } = usePay(d, p, run);
  return (
    <div className="space-y-3 pb-28">
      <p className="px-1 text-lg font-black text-navy">You're in. Pay to open the session.</p>
      <PayCard p={p} method={method} setMethod={setMethod} />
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
  const { method, setMethod, send } = usePay(d, p, run);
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
            <PayCard p={p} method={method} setMethod={setMethod} />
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
