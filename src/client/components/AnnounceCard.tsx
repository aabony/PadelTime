import { useState } from "react";
import type { SessionDetail } from "../../shared/types";
import { NOTIFY_WAYS } from "../../shared/gameTexts";
import { Api, ApiError, useLoad } from "../lib/api";
import { ask } from "./Ask";
import { Badge, Button, Card, ErrorNote, SectionHeader } from "./ui";

const people = (n: number) => `${n} player${n === 1 ? "" : "s"}`;

/** Admins only: text everyone who asked to hear about new games. */
export function AnnounceCard({ d }: { d: SessionDetail }) {
  const { data, error, reload } = useLoad(() => Api.announcement(d.id), [d.id, d.players.length, d.name, d.venue, d.startsAt]);
  const [busy, setBusy] = useState<"test" | "send" | null>(null);
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (error || !data) return null; // not an admin: no card

  const go = async (kind: "test" | "send", work: () => Promise<{ text: string; ok: boolean }>) => {
    setBusy(kind);
    setNote(null);
    setProblem(null);
    try {
      setNote(await work());
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 408 ? "That took too long. Some texts may have gone out: check the numbers here before you send again." : (e as Error).message);
    } finally {
      setBusy(null);
      reload();
    }
  };
  const send = async () => {
    const yes = await ask({ title: `Text ${people(data.count)}?`, body: "It goes out right away and can't be taken back. Anyone who joins the list later can be texted separately.", yes: "Send the text" });
    if (!yes) return;
    await go("send", async () => {
      let r = await Api.announce(d.id, { count: data.count });
      let { sent, failed } = r;
      while (r.left > 0) {
        r = await Api.announce(d.id, { count: r.left, more: true });
        sent += r.sent;
        failed += r.failed;
      }
      return { text: failed ? `Sent to ${people(sent)}. ${failed} didn't go through` : `Sent to ${people(sent)}`, ok: failed === 0 };
    });
  };
  const others = data.wants.gameWhatsapp + data.wants.gameEmail;
  const ready = data.configured && !data.blocked;

  return (
    <Card>
      <SectionHeader title="Announce this game" />
      <p className="text-sm text-muted">
        {others + data.wants.gameTexts === 0
          ? `None of your ${people(data.members)} asked to hear about new games yet.`
          : `Want to hear about new games: ${NOTIFY_WAYS.map((w) => `${w.label} ${data.wants[w.key]}`).join(" · ")}.`}{" "}
        Share <b className="text-navy">bhpadel.app/texts</b> to get more.
      </p>
      {others > 0 && <p className="mt-1 text-sm text-muted">This sends SMS only. For WhatsApp, share the invite link in your group.</p>}
      <p className="mt-3 break-words rounded-2xl bg-canvas px-3 py-2.5 text-sm text-navy">{data.text}</p>
      {(data.sent > 0 || data.unsure > 0 || data.failed.length > 0) && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          <Badge tone="sky">Sent {data.sent}</Badge>
          <Badge tone="emerald">Delivered {data.delivered}</Badge>
          {data.unsure > 0 && <Badge tone="amber">Not sure {data.unsure}</Badge>}
          {data.failed.length > 0 && <Badge tone="rose">Failed {data.failed.length}</Badge>}
        </div>
      )}
      {data.unsure > 0 && <p className="mt-2 text-sm text-muted">Not sure: Twilio didn't answer, so they may have got it. They won't be texted again.</p>}
      {data.failed.length > 0 && (
        <ul className="mt-2 text-sm text-rose-dark">
          {data.failed.map((f, i) => (
            <li key={i}>
              {f.name}: {f.error}
            </li>
          ))}
        </ul>
      )}
      {ready ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {data.count > 0 && (
            <Button busy={busy === "send"} disabled={busy !== null} onClick={send}>
              Text {people(data.count)}
            </Button>
          )}
          <Button variant="outline" busy={busy === "test"} disabled={busy !== null} onClick={() => go("test", async () => (await Api.announce(d.id, { test: true }), { text: "Sent to your phone", ok: true }))}>
            Send me a test
          </Button>
        </div>
      ) : (
        <p className="mt-3 text-sm font-semibold text-amber-dark">{data.configured ? data.blocked : "Texts aren't switched on yet: the phone carriers have to approve them first."}</p>
      )}
      {ready && data.count === 0 && data.wants.gameTexts > 0 && <p className="mt-2 text-sm text-muted">Everyone who picked SMS is already in this game or has been told.</p>}
      {note && <p className={`mt-2 text-sm font-semibold ${note.ok ? "text-mint-dark" : "text-rose-dark"}`}>{note.text}</p>}
      <ErrorNote message={problem} />
    </Card>
  );
}
