import { useState } from "react";
import { finishProfileMessage, namesFromLegacy } from "../../shared/profile";
import type { MemberRow } from "../../shared/members";
import { normalizePhone } from "../../shared/phone";
import { PROFILE_REMINDER_BUTTON, mayAskAgain, profileReminderText } from "../../shared/whatsapp";
import type { ProfileReminders } from "../../shared/whatsapp";
import { Api } from "../lib/api";
import { Badge, Button, ErrorNote, Modal } from "./ui";

/** Meta's reason, in words, for the ones an organizer can do something about. */
function reason(error: string | null): string {
  if (error?.startsWith("132001")) return "Meta hasn't approved the finish_profile template yet.";
  if (error?.startsWith("131026")) return "This number can't get WhatsApp messages.";
  return error ?? "It couldn't be sent.";
}

/** Admins only, on the members page: one WhatsApp message to everyone whose profile isn't finished. */
export function ProfileReminder({ data, reload }: { data: ProfileReminders | null; reload: () => void }) {
  const [open, setOpen] = useState(false);
  if (!data?.configured || (data.targets.length === 0 && data.messages.length === 0)) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Remind on WhatsApp
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Remind on WhatsApp">
        <Body data={data} reload={reload} />
      </Modal>
    </>
  );
}

function Body({ data, reload }: { data: ProfileReminders; reload: () => void }) {
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { targets, messages } = data;
  const n = targets.length;
  const people = `${n} ${n === 1 ? "person" : "people"}`;
  const count = (s: string) => messages.filter((m) => m.status === s).length;
  const failed = messages.filter((m) => m.status === "failed");

  const run = async (what: "test" | "send") => {
    setBusy(what);
    setNote(null);
    setError(null);
    try {
      const r = await Api.sendProfileReminders(what === "test" ? { test: true } : { count: n });
      setNote(what === "test" ? "Sent to your phone." : `Sent to ${r.sent}.${r.failed.length ? ` ${r.failed.length} couldn't be sent.` : ""}`);
    } catch (e) {
      setError(what === "test" ? reason((e as Error).message) : (e as Error).message);
    } finally {
      setBusy(null);
      setSure(false);
      if (what === "send") reload();
    }
  };

  return (
    <div className="space-y-4">
      {n > 0 ? (
        <>
          <div className="rounded-2xl bg-canvas p-4 text-ink">
            <p>{profileReminderText(targets[0].first, targets[0].missing)}</p>
            <p className="mt-3 border-t border-line pt-3 text-center font-bold text-royal">{PROFILE_REMINDER_BUTTON}</p>
          </div>
          <p className="text-sm text-help">Everyone with an unfinished profile and a phone number gets this once, with their own name and what they're missing.</p>
          <details className="text-sm">
            <summary className="cursor-pointer font-bold text-royal">See the {people}</summary>
            <ul className="mt-2 max-h-48 space-y-1 overflow-y-auto text-ink">
              {targets.map((t, i) => (
                <li key={i}>
                  <b className="text-navy">{t.name}</b>: {t.missing}
                </li>
              ))}
            </ul>
          </details>
        </>
      ) : (
        <p className="text-ink">Everyone with an unfinished profile has had their reminder.</p>
      )}
      {messages.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="sky">Sent {count("sent") + count("queued")}</Badge>
          <Badge tone="emerald">Delivered {count("delivered")}</Badge>
          <Badge tone="green">Read {count("read")}</Badge>
          {failed.length > 0 && <Badge tone="rose">Failed {failed.length}</Badge>}
        </div>
      )}
      {failed.length > 0 && (
        <ul className="max-h-32 space-y-0.5 overflow-y-auto text-xs text-muted">
          {failed.map((m, i) => (
            <li key={i}>
              {m.name}: {reason(m.error)}
            </li>
          ))}
        </ul>
      )}
      {note && <p className="text-sm font-semibold text-mint-dark">{note}</p>}
      <ErrorNote message={error} />
      {n > 0 && (
        <div className="space-y-2">
          <Button className="w-full" variant="secondary" busy={busy === "test"} disabled={busy !== null} onClick={() => void run("test")}>
            Send me a test
          </Button>
          <Button className="w-full" variant={sure ? "danger" : "primary"} busy={busy === "send"} disabled={busy !== null} onClick={() => (sure ? void run("send") : setSure(true))}>
            {sure ? `Tap again to message ${people} now` : `Send to ${people}`}
          </Button>
        </div>
      )}
    </div>
  );
}

const pill = "rounded-full bg-white px-3 py-1.5 font-bold text-navy";
const WORD: Record<string, string> = { queued: "sent", sent: "sent", delivered: "delivered", read: "read" };

/**
 * On one member's card: the same message from the BH Padel number, to just them. The organizer's
 * own WhatsApp stays as the way out while BH Padel can't send.
 */
export function AskOnWhatsApp({ m, data, reload }: { m: MemberRow; data: ProfileReminders | null; reload: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!data) return null;
  const last = data.messages.find((x) => x.userId === m.id);
  const asked = last && last.status !== "failed" ? last : null;
  const problem = error ?? (last?.status === "failed" ? last.error : null);
  const send = async () => {
    setBusy(true);
    setError(null);
    try {
      await Api.sendProfileReminders({ userId: m.id });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setSure(false);
      reload();
    }
  };
  const own = (
    <a
      href={`https://wa.me/${normalizePhone(m.phone).replace(/\D/g, "")}?text=${encodeURIComponent(finishProfileMessage(m.firstName ?? namesFromLegacy(m.name, m.email).firstName, window.location.origin))}`}
      target="_blank"
      rel="noreferrer"
      className={pill}
    >
      Use my WhatsApp
    </a>
  );
  if (!data.configured) return own;
  return (
    <>
      {asked && (
        <span className="shrink-0 font-semibold">
          Asked {new Date(asked.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}, {WORD[asked.status]}
        </span>
      )}
      {(!asked || mayAskAgain(asked.at, Date.now())) && (
        <button type="button" disabled={busy} onClick={() => (sure ? void send() : setSure(true))} className={sure ? "rounded-full bg-amber-dark px-3 py-1.5 font-bold text-white disabled:opacity-60" : pill}>
          {busy ? "Sending…" : sure ? "Tap again to send" : asked ? "Ask again" : "Ask on WhatsApp"}
        </button>
      )}
      {problem && (
        <>
          <p className="basis-full">Not sent. {reason(problem)}</p>
          {own}
        </>
      )}
    </>
  );
}
