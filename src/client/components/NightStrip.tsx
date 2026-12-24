import { useEffect, useState } from "react";
import { Api } from "../lib/api";
import { fmtDateTime } from "../lib/format";
import type { JoinInfo } from "../../shared/types";

/** The invite code in a `next` path ("/join/ABCD2345", also inside "/profile?next=…"), or null. */
export function inviteCode(next: string | null | undefined): string | null {
  let path = next ?? "";
  try {
    path = decodeURIComponent(path);
  } catch {
    // Not encoded properly: read it as it is.
  }
  return /\/join\/([A-Za-z0-9]+)/.exec(path)?.[1] ?? null;
}

/** While someone signs up from a night's link: which night this is for, across the top of the screen. */
export function NightStrip({ next }: { next: string | null | undefined }) {
  const code = inviteCode(next);
  const [night, setNight] = useState<JoinInfo | null>(null);
  useEffect(() => {
    if (!code) return;
    let live = true;
    // Only a reminder: if it can't load, signing up carries on without it.
    Api.joinInfo(code)
      .then((n) => live && setNight(n))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [code]);
  if (!code) return null;
  return (
    <div className="min-h-[76px] bg-royal px-5 py-4 text-white" data-testid="night-strip">
      {night && (
        <div className="mx-auto max-w-sm">
          <p className="truncate text-[17px] font-extrabold">{night.profileNight ? "BH Padel" : night.name}</p>
          <p className="truncate text-[15px]">
            {night.profileNight ? "Sign up or update your profile" : `${fmtDateTime(night.startsAt)}${night.venue ? ` at ${night.venue}` : ""}`}
          </p>
        </div>
      )}
    </div>
  );
}
