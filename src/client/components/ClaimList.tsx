import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { ClaimInfo, ClaimPlayer } from "../../shared/claim";
import { Logo } from "../App";
import { ClaimSheet } from "./ClaimSheet";
import { Icon } from "./Icon";
import { Button, ErrorNote, cls } from "./ui";

/** Letters only, no accents, so "jose" finds "José". */
const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Everyone who has played, with their points. Tap your name to claim it. */
export function ClaimList({
  code,
  info,
  signedIn,
  error,
  onStart,
  children,
}: {
  code: string;
  info: ClaimInfo;
  signedIn: boolean;
  error: string | null;
  onStart: () => void;
  children?: ReactNode;
}) {
  const { players, you } = info;
  // Signs people in if needed, then asks for what's missing, or shows the whole profile to look over.
  const profile = `/activate?next=${encodeURIComponent(`/join/${code}`)}`;
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState<ClaimPlayer | null>(null);
  const ranked = useMemo(() => players.map((p, i) => ({ ...p, place: i + 1 })), [players]);
  const shown = ranked.filter((p) => plain(p.name).includes(plain(find.trim())));
  return (
    <div className="min-h-dvh bg-canvas pb-32">
      <div className="bg-royal px-5 pb-16 pt-7 text-white">
        <div className="mx-auto max-w-lg">
          <div className="inline-flex rounded-full bg-white px-3 py-1.5">
            <Logo to="/" />
          </div>
          <h1 className="mt-5 text-[40px] font-black leading-none tracking-tight">Claim your profile</h1>
          <p className="mt-3 text-[17px]">You've already played with us, so your points are here. Find your name and make it yours.</p>
        </div>
      </div>
      <div className="mx-auto -mt-9 max-w-lg px-3">
        {children}
        <input
          type="search"
          aria-label="Find your name"
          placeholder="Find your name"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className="h-[60px] w-full rounded-2xl border-2 border-line-strong bg-white px-5 text-lg font-semibold text-navy shadow-lg outline-none placeholder:font-medium placeholder:text-help focus:border-royal"
        />
        <ErrorNote message={error} />
        <ul className="mt-3 overflow-hidden rounded-2xl border border-line bg-white">
          {shown.map((p) => (
            <li key={p.id} className="border-t border-line first:border-t-0">
              <button
                type="button"
                disabled={p.claimed || p.id === you}
                onClick={() => setPicked(p)}
                className={cls("flex w-full items-center gap-3 px-4 py-3 text-left", p.id === you ? "bg-lime-soft" : !p.claimed && "hover:bg-royal-soft/50")}
              >
                <span
                  className={cls(
                    "tabular flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-black",
                    p.place === 1 ? "bg-lime text-navy" : p.place <= 3 ? "bg-royal text-white" : "bg-canvas text-help",
                  )}
                >
                  {p.place}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[17px] font-extrabold text-navy">{p.name}</span>
                  <span className="tabular block text-sm text-help">
                    {p.games} game{p.games === 1 ? "" : "s"}, {p.nights} night{p.nights === 1 ? "" : "s"}
                  </span>
                </span>
                <span className="tabular text-right text-xl font-black leading-none text-navy">
                  {p.points}
                  <span className="block pt-0.5 text-xs font-semibold text-help">points</span>
                </span>
                {p.id === you ? (
                  <span className="w-[74px] text-center text-sm font-black text-navy">You</span>
                ) : p.claimed ? (
                  <span className="flex w-[74px] items-center justify-center gap-1 text-sm font-bold text-mint-dark">
                    <Icon name="check" /> Claimed
                  </span>
                ) : (
                  <span className="w-[74px] rounded-full bg-royal py-2 text-center text-sm font-bold text-white">Claim</span>
                )}
              </button>
            </li>
          ))}
          {shown.length === 0 && <li className="px-5 py-8 text-center text-help">Nobody by that name yet. Tap "I'm new" below.</li>}
        </ul>
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto max-w-lg">
          <Link to={profile} onClick={onStart} className="block">
            <Button variant="secondary" className="w-full" size="lg">
              {signedIn ? "Check my profile" : "I'm new, sign me up"}
            </Button>
          </Link>
        </div>
      </div>
      {picked && <ClaimSheet code={code} player={picked} onClose={() => setPicked(null)} onStart={onStart} />}
    </div>
  );
}
