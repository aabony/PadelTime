import { useState } from "react";
import { Api, useLoad } from "../lib/api";
import { fmtDateTime, fromLocalInputValue, plural, toLocalInputValue } from "../lib/format";
import { REMINDERS, type NightReminder, type ReminderKind, type RemindersSummary } from "../../shared/reminders";
import { nameStep, type AutoReminderKind } from "../../shared/whatsapp";
import { RemindDays } from "./PriceFields";
import { Icon } from "./Icon";
import { Button, Card, cls, ErrorNote, Input, Modal, SectionHeader } from "./ui";

export interface ReminderNight {
  id: string;
  name: string;
  startsAt: number | null;
}

/**
 * Organizer only: what goes out for this night, on WhatsApp (payment reminders by email and SMS too). The automatic reminders (each can be
 * switched off), the ones the organizer planned, and a button to send or plan another.
 */
export function RemindersCard({ night, players, title = "Reminders" }: { night: ReminderNight; /** Reload when this changes. */ players?: number; title?: React.ReactNode }) {
  const { data, error, reload } = useLoad(() => Api.reminders(night.id), [night.id, night.startsAt, players]);
  const [adding, setAdding] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  if (error || !data) return null; // not their night: no card
  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    setProblem(null);
    setNote(null);
    try {
      await fn();
    } catch (e) {
      setProblem((e as Error).message);
    } finally {
      setBusy(null);
      reload();
    }
  };
  const planned = data.reminders.filter((r) => r.status === "planned");
  const done = data.reminders.filter((r) => r.status !== "planned").reverse();
  const pay = data.open ? data.payment : null;
  const payAhead = pay?.at != null && pay.at > Date.now();
  const payRow = pay && (
    <li key="payment" className="flex items-center gap-3 py-2.5 first:pt-0">
      <div className={cls("min-w-0 flex-1", !payAhead && "opacity-60")}>
        <p className="font-bold text-navy">Payment reminder</p>
        <p className="text-sm text-muted">
          {payAhead ? fmtDateTime(pay.at) : pay.days === 0 ? "Off" : pay.at == null ? "Once the game has a date" : "That time has passed"}
        </p>
      </div>
      <RemindDays value={pay.days} disabled={busy !== null} onChange={(paymentRemindDays) => void act("payment", () => Api.updateSession(night.id, { paymentRemindDays }))} />
    </li>
  );
  const upcoming = [
    ...data.autos.filter((a) => a.at > Date.now()).map((a) => ({ at: a.at, auto: a, own: null })),
    ...planned.map((r) => ({ at: r.at, auto: null, own: r })),
  ].sort((a, b) => a.at - b.at);
  if (!data.open && done.length === 0 && data.problems.length === 0) return null;

  return (
    <Card>
      <SectionHeader
        title={title}
        action={
          data.configured && data.open ? (
            <Button size="sm" onClick={() => setAdding(true)}>
              Add reminder
            </Button>
          ) : undefined
        }
      />
      {!data.configured ? (
        <p className="text-sm text-muted">WhatsApp isn't connected yet. Once the WhatsApp keys are added, reminders can go out from here.</p>
      ) : (
        <div className="space-y-3">
          {data.open && upcoming.length === 0 && !pay && <p className="text-sm text-muted">{night.startsAt == null ? "Set the date and time to plan reminders." : "Nothing planned."}</p>}
          {data.open && (upcoming.length > 0 || pay) && (
            <ul className="divide-y divide-line">
              {payRow}
              {upcoming.map(({ at, auto, own }) => (
                <li key={auto?.kind ?? own!.id} className="flex items-center gap-3 py-2.5 first:pt-0">
                  <div className={cls("min-w-0 flex-1", auto && !auto.on && "opacity-50")}>
                    <p className="font-bold text-navy">{auto?.label ?? REMINDERS[own!.kind].label}</p>
                    <p className="text-sm text-muted">
                      {fmtDateTime(at)}
                      {auto && " · automatic"}
                      {own && night.startsAt != null && own.at >= night.startsAt && " · after the start, won't be sent"}
                    </p>
                  </div>
                  {auto ? (
                    <Switch
                      on={auto.on}
                      label={auto.label}
                      busy={busy !== null}
                      onChange={(on) => void act(auto.kind, () => Api.setAutoReminder(night.id, auto.kind as AutoReminderKind, on))}
                    />
                  ) : (
                    <button
                      type="button"
                      aria-label={`Remove ${REMINDERS[own!.kind].label}`}
                      disabled={busy !== null}
                      onClick={() => void act(own!.id, () => Api.deleteReminder(night.id, own!.id))}
                      className="flex size-11 items-center justify-center rounded-full text-muted hover:bg-canvas hover:text-rose-dark"
                    >
                      <Icon name="trash" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {note && <p className="text-sm font-semibold text-mint-dark">{note}</p>}
          <ErrorNote message={problem} />
          {done.length > 0 && (
            <ul className="space-y-1 rounded-2xl bg-canvas px-4 py-3 text-sm text-muted">
              {done.map((r) => (
                <li key={r.id}>
                  <b className="text-navy">{REMINDERS[r.kind].label}</b> {fmtDateTime(r.at)}: {outcome(r)}
                </li>
              ))}
            </ul>
          )}
          {data.problems.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer font-semibold text-rose-dark">Couldn't send to {data.problems.map((p) => p.name).join(", ")}</summary>
              <ul className="mt-1 space-y-0.5 text-xs text-muted">
                {data.problems.map((p, i) => (
                  <li key={i}>
                    {p.name}: {p.error}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {data.problems.some((p) => p.error.startsWith("133010")) && <ConnectNumber />}
        </div>
      )}
      <Modal open={adding} onClose={() => setAdding(false)} title="Add reminder">
        <AddReminder
          night={night}
          data={data}
          onDone={(text) => {
            setAdding(false);
            setNote(text);
            reload();
          }}
          onStale={reload}
        />
      </Modal>
    </Card>
  );
}

function outcome(r: NightReminder): string {
  if (r.status === "sending") return "sending";
  if (r.status === "missed") return "not sent, its time had passed";
  if (r.sent === 0 && r.failed === 0) return "nobody needed it";
  return `sent to ${r.sent}${r.failed ? `, ${r.failed} couldn't be sent` : ""}`;
}

function Switch({ on, label, busy, onChange }: { on: boolean; label: string; busy: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={busy} onClick={() => onChange(!on)} className="flex h-11 items-center px-1">
      <span className={cls("flex h-7 w-12 items-center rounded-full p-1 transition-colors", on ? "bg-royal" : "bg-line-strong")}>
        <span className={cls("size-5 rounded-full bg-white transition-transform", on && "translate-x-5")} />
      </span>
    </button>
  );
}

/** Two days before the game at the same time, or an hour from now when that has passed. */
function suggestedTime(startsAt: number | null): number {
  const quarter = 15 * 60_000;
  const early = (startsAt ?? 0) - 2 * 24 * 3600_000;
  return early > Date.now() ? early : Math.ceil((Date.now() + 3600_000) / quarter) * quarter;
}

function AddReminder({ night, data, onDone, onStale }: { night: ReminderNight; data: RemindersSummary; onDone: (note: string) => void; onStale: () => void }) {
  const [kind, setKind] = useState<ReminderKind>(data.kinds[0]?.kind ?? "game_reminder");
  const [later, setLater] = useState(night.startsAt != null);
  const [when, setWhen] = useState(() => toLocalInputValue(suggestedTime(night.startsAt)));
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const picked = data.kinds.find((k) => k.kind === kind);
  const n = picked?.people.length ?? 0;
  const label = REMINDERS[kind].label;
  const says = REMINDERS[kind].says
    .replace("{night}", night.name)
    .replace("{when}", night.startsAt ? fmtDateTime(night.startsAt).replace(" · ", " at ") : "game night")
    .replace("{link}", "[the night's link]");

  const go = async () => {
    if (!later && !sure) return setSure(true);
    setBusy(true);
    setError(null);
    try {
      if (later) {
        const at = fromLocalInputValue(when);
        if (at == null) throw new Error("Pick a date and time");
        await Api.addReminder(night.id, { kind, at });
        onDone(`${label} planned for ${fmtDateTime(at)}.`);
      } else {
        const r = await Api.addReminder(night.id, { kind, count: n });
        onDone(`${label} sent to ${plural(r.sent ?? 0, "player")}.${r.failed ? ` ${r.failed} couldn't be sent.` : ""}`);
      }
    } catch (e) {
      setError((e as Error).message);
      onStale();
    } finally {
      setBusy(false);
      setSure(false);
    }
  };
  const choice = (active: boolean) => cls("w-full rounded-2xl border-2 px-4 py-3 text-left", active ? "border-royal bg-sky-soft" : "border-line bg-white");

  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Which reminder" className="space-y-2">
        {data.kinds.map((k) => (
          <button
            key={k.kind}
            type="button"
            role="radio"
            aria-checked={k.kind === kind}
            className={choice(k.kind === kind)}
            onClick={() => {
              setKind(k.kind);
              setSure(false);
              setError(null);
            }}
          >
            <span className="block font-bold text-navy">{REMINDERS[k.kind].label}</span>
            <span className="block text-sm text-muted">
              {REMINDERS[k.kind].who}: {plural(k.people.length, "player")} right now
            </span>
          </button>
        ))}
      </div>
      <p className="break-words rounded-2xl bg-canvas p-4 text-sm text-ink">{says}</p>
      <div role="radiogroup" aria-label="When" className="grid grid-cols-2 gap-2">
        {[true, false].map((l) => (
          <button
            key={String(l)}
            type="button"
            role="radio"
            aria-checked={later === l}
            disabled={l && night.startsAt == null}
            className={cls(choice(later === l), "text-center font-bold text-navy disabled:opacity-50")}
            onClick={() => {
              setLater(l);
              setSure(false);
              setError(null);
            }}
          >
            {l ? "Pick a time" : "Send now"}
          </button>
        ))}
      </div>
      {later ? (
        <div>
          <Input type="datetime-local" aria-label="Date and time" step={900} value={when} onChange={(e) => setWhen(e.target.value)} />
          <p className="mt-1.5 text-xs text-help">Goes out within 15 minutes of this time, to whoever it applies to by then.</p>
        </div>
      ) : (
        n > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer font-bold text-royal">See who gets it</summary>
            <p className="mt-1 text-ink">{picked!.people.join(", ")}</p>
          </details>
        )
      )}
      {(picked?.noPhone.length ?? 0) > 0 && <p className="text-xs text-help">{kind === "payment_reminder" ? "No phone or email" : "No phone number"} on file: {picked!.noPhone.join(", ")}</p>}
      {(picked?.off.length ?? 0) > 0 && <p className="text-xs text-help">Switched these messages off: {picked!.off.join(", ")}</p>}
      <ErrorNote message={error} />
      <Button className="w-full" variant={sure ? "danger" : "primary"} busy={busy} disabled={busy || (!later && n === 0)} onClick={() => void go()}>
        {later ? "Schedule reminder" : n === 0 ? "Nobody needs this one right now" : sure ? `Tap again to message ${plural(n, "player")}` : `Send to ${plural(n, "player")} now`}
      </Button>
    </div>
  );
}

/** Shown when Meta says the business number isn't registered yet (133010): one tap to switch it on. */
function ConnectNumber() {
  const [done, setDone] = useState(false);
  if (done) return <p className="text-sm font-semibold text-mint-dark"><Icon name="check" /> Number connected. Send the reminder again.</p>;
  return (
    <div className="rounded-2xl bg-amber-soft p-3 text-sm">
      <p className="font-semibold text-amber-dark">Your WhatsApp number isn't switched on for sending yet.</p>
      <p className="mt-1 text-xs text-muted">
        Enter the 6-digit PIN you set when adding the number in Meta (or pick a new one if you didn't set one), then tap Connect.
      </p>
      <PinForm label="Connect number" onDone={() => setDone(true)} />
    </div>
  );
}

/** Admins: Meta approved a new name for the number, but shows it only once the number is registered again. */
export function WhatsAppName() {
  const { data, reload } = useLoad(() => Api.whatsAppName(), []);
  const [done, setDone] = useState(false);
  if (!data?.name) return null;
  if (data.name === data.wanted) return done ? <p className="text-sm font-semibold text-mint-dark"><Icon name="check" /> WhatsApp now shows {data.name}.</p> : null;
  const step = nameStep(data, data.wanted);
  return (
    <Card className="space-y-2 p-4">
      <p className="font-bold text-navy">WhatsApp still shows your name as {data.name}</p>
      <p className="text-sm text-muted">
        {step.text}
      </p>
      {data.newStatus && (
        <p className="text-xs text-help">
          Meta's answer: {data.newName ?? "no new name"}, {data.newStatus.toLowerCase().replace(/_/g, " ")}
        </p>
      )}
      {done ? (
        <p className="text-sm font-semibold text-ink">Meta accepted it. The new name can take a little while to show, so check back later.</p>
      ) : step.apply && (
        <PinForm
          label="Apply the new name"
          onDone={() => {
            setDone(true);
            reload();
          }}
        />
      )}
    </Card>
  );
}

function PinForm({ label, onDone }: { label: string; onDone: () => void }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <>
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
              setPin("");
              onDone();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {label}
        </Button>
      </div>
      <ErrorNote message={error} />
    </>
  );
}
