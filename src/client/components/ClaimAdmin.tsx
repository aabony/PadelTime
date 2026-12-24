import { useEffect, useRef, useState } from "react";
import { cardHash } from "../../shared/claim";
import type { ClaimInfo, ClaimRequest } from "../../shared/claim";
import { Api } from "../lib/api";
import { CARD_H, CARD_W, drawClaimCard } from "../lib/claimCard";
import { Button, Card, ErrorNote } from "./ui";

/** Only organizers see this, on top of the claim list: who is waiting for a yes, and the link's picture. */
export function ClaimAdmin({ code, info, onChange }: { code: string; info: ClaimInfo; onChange: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [card, setCard] = useState("Drawing the picture for the link…");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [approved, setApproved] = useState<ClaimRequest[]>([]);
  const hash = cardHash(info.players);
  const stored = info.admin?.cardHash;

  // The picture is made here, so opening this page is what brings it up to date.
  useEffect(() => {
    let live = true;
    (async () => {
      const el = canvas.current;
      if (!el) return;
      await drawClaimCard(el, info.players);
      if (stored !== hash) {
        const png = await new Promise<Blob | null>((r) => el.toBlob(r, "image/png"));
        if (!png) throw new Error("no picture");
        await Api.saveClaimCard(code, hash, png);
      }
      if (live) setCard("This is the picture people see with the link. It updates when you open this page.");
    })().catch(() => live && setCard("The picture for the link couldn't be saved. Reload to try again."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hash]);

  const answer = async (r: ClaimRequest, approve: boolean) => {
    setBusy(r.id + approve);
    setError(null);
    try {
      await Api.answerClaim(r.id, approve);
      if (approve) setApproved((a) => [...a, r]);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };
  const tell = (r: ClaimRequest) => {
    const text = `Hi ${r.name.split(" ")[0]}! Your BH Padel points are yours now. Open this link to finish your profile: ${window.location.origin}/join/${code}`;
    return r.contact.includes("@")
      ? `mailto:${r.contact}?subject=${encodeURIComponent("Your BH Padel profile")}&body=${encodeURIComponent(text)}`
      : `https://wa.me/${r.contact.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
  };
  const claimed = info.players.filter((p) => p.claimed).length;

  return (
    <Card className="mb-3">
      <p className="text-sm font-bold text-royal">Only you see this box</p>
      <p className="mt-1 text-lg font-black text-navy">
        {claimed} of {info.players.length} claimed
      </p>
      {(info.admin?.requests ?? []).map((r) => (
        <div key={r.id} className="mt-3 border-t border-line pt-3">
          <p className="text-ink">
            <b className="text-navy">{r.name}</b> signed in with {r.contact} and says they are <b className="text-navy">{r.player}</b>.
          </p>
          <div className="mt-2 flex gap-2">
            <Button className="flex-1" busy={busy === `${r.id}true`} onClick={() => void answer(r, true)}>
              Yes, it's them
            </Button>
            <Button className="flex-1" variant="secondary" busy={busy === `${r.id}false`} onClick={() => void answer(r, false)}>
              No
            </Button>
          </div>
        </div>
      ))}
      {approved.map((r) => (
        <p key={r.id} className="mt-3 border-t border-line pt-3 text-ink">
          {r.player} has their profile.{" "}
          <a className="font-bold text-royal" href={tell(r)} target="_blank" rel="noreferrer">
            {r.contact.includes("@") ? "Email them" : "Tell them on WhatsApp"}
          </a>
        </p>
      ))}
      <ErrorNote message={error} />
      <canvas ref={canvas} width={CARD_W} height={CARD_H} className="mt-3 w-full rounded-xl" aria-label="The picture chat apps show with this link" />
      <p className="mt-2 text-sm text-help">{card}</p>
    </Card>
  );
}
