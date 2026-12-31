import { useState } from "react";
import type { MemberRow } from "../../shared/members";
import { Api } from "../lib/api";

const WORD = { confirmed: "WhatsApp confirmed", waiting: "WhatsApp not confirmed yet", failed: "WhatsApp welcome not sent" };

/** On a member's card: whether they've confirmed our WhatsApp messages reach them, and the welcome that asks. */
export function WhatsAppReached({ m, canSend, reload }: { m: MemberRow; canSend: boolean; reload: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!m.whatsapp && !canSend) return null;
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await Api.sendWelcome(m.id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setSure(false);
      reload();
    }
  };
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
      {m.whatsapp && <span className={m.whatsapp === "confirmed" ? "font-semibold text-mint-dark" : "text-muted"}>{WORD[m.whatsapp]}</span>}
      {canSend && m.whatsapp !== "confirmed" && (
        <button type="button" disabled={busy} onClick={() => (sure ? void send() : setSure(true))} className="py-1 font-bold text-royal hover:text-royal-dark disabled:opacity-60">
          {busy ? "Sending…" : sure ? "Tap again to send" : m.whatsapp === "failed" ? "Try again" : m.whatsapp ? "Send again" : "Send WhatsApp welcome"}
        </button>
      )}
      {error && <span className="basis-full text-rose-dark">Not sent. {error}</span>}
    </div>
  );
}
