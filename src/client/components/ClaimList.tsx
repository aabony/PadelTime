import type { ReactNode } from "react";
import type { ClaimInfo } from "../../shared/claim";
import { Logo } from "../App";
import { ClaimBox } from "./ClaimBox";
import { Icon } from "./Icon";
import { ErrorNote, cls } from "./ui";

/** Claim your profile: one box for a number or email, over everyone who has played and their points. */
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
  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="bg-royal px-5 pb-16 pt-7 text-white">
        <div className="mx-auto max-w-lg">
          <div className="inline-flex rounded-full bg-white px-3 py-1.5">
            <Logo to="/" />
          </div>
          <h1 className="mt-5 text-[40px] font-black leading-none tracking-tight">Claim your profile</h1>
          <p className="mt-2 text-[26px] font-black leading-tight tracking-tight text-lime">Count your points</p>
          <p className="mt-3 text-[17px]">We'll send you a code and find your profile. New? Sign up the same way.</p>
        </div>
      </div>
      <div className="mx-auto -mt-9 max-w-lg space-y-3 px-3">
        {children}
        <ClaimBox code={code} you={!!info.you} signedIn={signedIn} onStart={onStart} />
        <ErrorNote message={error} />
        <h2 className="px-1 pt-3 text-xl font-black text-navy">Everyone who has played</h2>
        <ol className="overflow-hidden rounded-2xl border border-line bg-white">
          {info.players.map((p, i) => (
            <li key={p.id} className={cls("flex items-center gap-3 border-t border-line px-4 py-3 first:border-t-0", p.id === info.you && "bg-lime-soft")}>
              <span
                className={cls(
                  "tabular flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-black",
                  i === 0 ? "bg-lime text-navy" : i < 3 ? "bg-royal text-white" : "bg-canvas text-help",
                )}
              >
                {i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[17px] font-extrabold text-navy">
                  {p.name}
                  {p.id === info.you && " (you)"}
                </span>
                <span className="tabular block text-sm text-help">
                  {p.games} game{p.games === 1 ? "" : "s"}, {p.nights} night{p.nights === 1 ? "" : "s"}
                  {p.claimed && (
                    <span className="ml-2 font-bold text-mint-dark">
                      <Icon name="check" /> Claimed
                    </span>
                  )}
                </span>
              </span>
              <span className="tabular text-right text-xl font-black leading-none text-navy">
                {p.points}
                <span className="block pt-0.5 text-xs font-semibold text-help">points</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
