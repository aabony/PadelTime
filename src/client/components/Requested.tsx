import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { money } from "../../shared/payments";
import type { JoinInfo } from "../../shared/types";
import { fmtTimeRange } from "../lib/format";
import { Icon } from "./Icon";
import { Button, Card, ErrorNote } from "./ui";

/** Asked to join a night: waiting for the organizer, or told there's no room this time. */
export function Requested({ night, name, busy, error, onTakeBack, onSendLink }: { night: JoinInfo; name: string; busy: string | null; error: string | null; onTakeBack: () => void; onSendLink: () => Promise<boolean> }) {
  const [sure, setSure] = useState(false);
  const [sent, setSent] = useState(false);
  const { pathname } = useLocation();
  const toConfirm = night.myWhatsapp === "sent" || night.myWhatsapp === "changed";
  const declined = night.myRequest === "declined";
  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="bg-royal px-6 pb-9 pt-11 text-center text-white">
        <img src="/icon.svg" alt="BH Padel" className="mx-auto size-20 rounded-[18px] ring-4 ring-white" />
        <h1 className="mt-5 break-words text-4xl font-black leading-tight tracking-tight">
          {declined ? "Not this time" : toConfirm ? "One more step" : "Request sent"}
          {name && `, ${name}`}
        </h1>
        <p className="mt-2 text-[17px]">
          {declined ? "The organizer couldn't fit you in for this night. We'd love to see you at the next one." : toConfirm ? "Confirm your WhatsApp to finish your request." : "The organizer is looking at it. We'll message you when you're approved."}
        </p>
      </div>
      <div className="mx-auto max-w-lg space-y-3.5 px-5 pt-5">
        <Card>
          <h2 className="text-xl font-black leading-tight tracking-tight text-navy">{night.name}</h2>
          <p className="mt-1.5 text-muted">{fmtTimeRange(night.startsAt, night.durationMin)}</p>
          {night.venue && <p className="text-muted">{night.venue}</p>}
        </Card>
        {!declined && night.myWhatsapp === "confirmed" && (
          <p className="flex items-center gap-2.5 rounded-2xl bg-mint-soft px-4 py-3 font-bold text-mint-dark">
            <Icon name="check" /> WhatsApp confirmed. We'll message you there.
          </p>
        )}
        {!declined && toConfirm && (
          <Card className="border-royal/30">
            <h2 className="text-lg font-black text-navy">{night.myWhatsapp === "sent" ? "Check your WhatsApp" : "Confirm your new number"}</h2>
            <p className="mt-1 text-muted">
              {night.myWhatsapp === "sent" ? "We sent you a link. Tap it so we know our messages reach you." : "We'll send a link on WhatsApp. Tap it so we know our messages reach you."}
            </p>
            <Button className="mt-4 w-full" variant="secondary" busy={busy === "link"} disabled={sent} onClick={async () => setSent(await onSendLink())}>
              {sent ? "Sent" : night.myWhatsapp === "sent" ? "Send it again" : "Send the link"}
            </Button>
            <p className="mt-2 text-center">
              <Link to={`/profile?next=${encodeURIComponent(pathname)}`} className="inline-block px-3 py-1.5 font-bold text-royal hover:text-royal-dark">
                Change my number
              </Link>
            </p>
          </Card>
        )}
        {!declined && night.charging && !!night.myPriceCents && (
          <Card className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-navy">Your price</h2>
              <p className="text-muted">You pay only once you're approved</p>
            </div>
            <span className="tabular text-3xl font-black text-navy">{money(night.myPriceCents)}</span>
          </Card>
        )}
        <ErrorNote message={error} />
        {declined && (
          <Link to="/app" className="flex w-full items-center justify-center rounded-full bg-royal px-6 py-3.5 text-base font-bold text-white transition-colors hover:bg-royal-dark">
            See other nights
          </Link>
        )}
        {!declined &&
          (sure ? (
            <Card>
              <p className="font-bold text-navy">Take back your request?</p>
              <p className="mt-1 text-muted">You can ask again later, but your place in line starts over.</p>
              <div className="mt-4 flex gap-2">
                <Button className="flex-1" variant="danger" busy={busy === "takeback"} onClick={onTakeBack}>
                  Take it back
                </Button>
                <Button className="flex-1" variant="secondary" onClick={() => setSure(false)}>
                  Keep it
                </Button>
              </div>
            </Card>
          ) : (
            <p className="pt-1 text-center text-muted">
              Can't make it anymore?
              <button type="button" className="mx-auto block px-3 py-1.5 font-bold text-royal hover:text-royal-dark" onClick={() => setSure(true)}>
                Take back my request
              </button>
            </p>
          ))}
      </div>
    </div>
  );
}
