import { useEffect, useRef, useState } from "react";
import { cardHash } from "../../shared/claim";
import type { ClaimInfo } from "../../shared/claim";
import { Api } from "../lib/api";
import { CARD_H, CARD_W, drawClaimCard } from "../lib/claimCard";
import { Card } from "./ui";

/** Only organizers see this, on top of the claim list: how many have claimed, and the link's picture. */
export function ClaimAdmin({ code, info }: { code: string; info: ClaimInfo }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [card, setCard] = useState("Drawing the picture for the link…");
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

  const claimed = info.players.filter((p) => p.claimed).length;

  return (
    <Card className="mb-3">
      <p className="text-sm font-bold text-royal">Only you see this box</p>
      <p className="mt-1 text-lg font-black text-navy">
        {claimed} of {info.players.length} claimed
      </p>
      <canvas ref={canvas} width={CARD_W} height={CARD_H} className="mt-3 w-full rounded-xl" aria-label="The picture chat apps show with this link" />
      <p className="mt-2 text-sm text-help">{card}</p>
    </Card>
  );
}
