import { Icon } from "./Icon";
import { useState } from "react";
import { Api, useLoad } from "../lib/api";
import type { SessionDetail } from "../../shared/types";
import { WA_TEMPLATES, type WhatsAppSummary } from "../../shared/whatsapp";
import { Badge, Button, Card, ErrorNote, SectionHeader } from "./ui";

/**
 * Organizer only: WhatsApp reminders for this night. Shows what's gone out
 * (sent → delivered → read, or failed), who has no phone, and a button to
 * remind everyone who hasn't had one yet.
 */
export function WhatsAppCard({ d }: { d: SessionDetail }) {
  const { data, error, reload } = useLoad(() => Api.whatsapp(d.id), [d.id, d.players.length]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [confirmAgain, setConfirmAgain] = useState(false);

  if (error) return null; // not an organizer, or an older server: no card
  if (!data) return null;

  const send = async (again: boolean) => {
    setBusy(true);
    setSendError(null);
    setNote(null);
    try {
      const r = await Api.sendReminder(d.id, again);
      const parts = [`Sent to ${r.sent} player${r.sent === 1 ? "" : "s"}`];
      if (r.failed.length) parts.push(`${r.failed.length} couldn't be sent`);
      setNote({ text: parts.join(" · "), ok: r.sent > 0 || r.failed.length === 0 });
      setConfirmAgain(false);
      reload();
    } catch (e) {
      setSendError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <SectionHeader title="WhatsApp reminders" />
      {!data.configured ? (
        <p className="text-sm text-muted">WhatsApp isn't connected yet. Once the WhatsApp keys are added, reminders can go out from here.</p>
      ) : (
        <Body d={d} data={data} busy={busy} send={send} confirmAgain={confirmAgain} setConfirmAgain={setConfirmAgain} />
      )}
      {note && <p className={`mt-2 text-sm font-semibold ${note.ok ? "text-mint-dark" : "text-rose-dark"}`}>{note.text}</p>}
      <ErrorNote message={sendError} />
    </Card>
  );
}

function Body({
  d,
  data,
  busy,
  send,
  confirmAgain,
  setConfirmAgain,
}: {
  d: SessionDetail;
  data: WhatsAppSummary;
  busy: boolean;
  send: (again: boolean) => void;
  confirmAgain: boolean;
  setConfirmAgain: (v: boolean) => void;
}) {
  const reminders = data.messages.filter((m) => m.kind === "game_reminder");
  // The latest message per player counts (a resend replaces the earlier one).
  const latest = new Map<string, (typeof reminders)[number]>();
  for (const m of reminders) if (!latest.has(m.playerId ?? m.name)) latest.set(m.playerId ?? m.name, m);
  const count = (s: string) => [...latest.values()].filter((m) => m.status === s).length;
  const failed = [...latest.values()].filter((m) => m.status === "failed");
  const others = data.messages.filter((m) => m.kind !== "game_reminder");

  return (
    <div className="space-y-3">
      {data.autoRemindHours > 0 && d.startsAt != null && (
        <p className="text-sm text-muted">
          Everyone signed up gets a reminder automatically {data.autoRemindHours} hour{data.autoRemindHours === 1 ? "" : "s"} before the start.
        </p>
      )}
      {latest.size > 0 && (
        <div className="flex flex-wrap gap-1.5">
          <Badge tone="sky">Sent {count("sent")}</Badge>
          <Badge tone="emerald">Delivered {count("delivered")}</Badge>
          <Badge tone="green">Read {count("read")}</Badge>
          {failed.length > 0 && <Badge tone="rose">Failed {failed.length}</Badge>}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button busy={busy && !confirmAgain} disabled={data.toRemind === 0} onClick={() => send(false)}>
          {data.toRemind === 0 && latest.size > 0
            ? "Everyone's been reminded"
            : `Send reminder to ${data.toRemind} player${data.toRemind === 1 ? "" : "s"}`}
        </Button>
        {latest.size > 0 &&
          (confirmAgain ? (
            <Button variant="danger" busy={busy} onClick={() => send(true)}>
              Tap again to remind everyone again
            </Button>
          ) : (
            <Button variant="subtle" onClick={() => setConfirmAgain(true)}>
              Send again
            </Button>
          ))}
      </div>
      {failed.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-semibold text-rose-dark">Couldn't send to {failed.map((m) => m.name).join(", ")}</summary>
          <ul className="mt-1 space-y-0.5 text-xs text-muted">
            {failed.map((m) => (
              <li key={m.playerId ?? m.name}>
                {m.name}: {m.error ?? "failed"}
              </li>
            ))}
          </ul>
        </details>
      )}
      {failed.some((m) => m.error?.startsWith("133010")) && <ConnectNumber />}
      {data.noPhone.length > 0 && (
        <p className="text-xs text-faint">No phone number on file: {data.noPhone.join(", ")}</p>
      )}
      {others.length > 0 && (
        <p className="text-xs text-faint">
          Also sent: {others.map((m) => `${WA_TEMPLATES[m.kind]?.label ?? m.kind} to ${m.name} (${m.status})`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** Shown when Meta says the business number isn't registered yet (133010): one tap to switch it on. */
function ConnectNumber() {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (done) return <p className="text-sm font-semibold text-mint-dark"><Icon name="check" /> Number connected. Tap "Send reminder" to try again.</p>;
  return (
    <div className="rounded-2xl bg-amber-soft p-3 text-sm">
      <p className="font-semibold text-amber-dark">Your WhatsApp number isn't switched on for sending yet.</p>
      <p className="mt-1 text-xs text-muted">
        Enter the 6-digit PIN you set when adding the number in Meta (or pick a new one if you didn't set one), then tap Connect.
      </p>
      <div className="mt-2 flex gap-2">
        <input
          aria-label="WhatsApp PIN"
          inputMode="numeric"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          className="w-28 rounded-xl border border-line bg-white px-3 py-2 font-mono tracking-widest"
          placeholder="••••••"
        />
        <Button
          size="sm"
          busy={busy}
          disabled={pin.length !== 6}
          onClick={async () => {
            setBusy(true);
            setError(null);
            try {
              await Api.registerWhatsApp(pin);
              setDone(true);
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Connect number
        </Button>
      </div>
      <ErrorNote message={error} />
    </div>
  );
}
