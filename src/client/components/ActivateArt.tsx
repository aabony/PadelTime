import { Icon } from "./Icon";
import { Scene } from "./LandingArt";
import { LevelBalls, PlayerFace } from "./PlayerArt";

// Pictures for the /activate page: what is waiting in a player's profile. No made-up numbers, only bars.

const Bar = ({ className }: { className: string }) => <span className={`block h-2.5 rounded-full ${className}`} />;

/** The night's table, with your row lit up. */
export function PointsScene() {
  return (
    <Scene>
      <div className="w-full max-w-[240px] overflow-hidden rounded-2xl border-2 border-navy bg-white">
        {[
          { you: false, name: "w-16", points: "w-14" },
          { you: true, name: "", points: "w-12" },
          { you: false, name: "w-20", points: "w-9" },
        ].map((r, i) => (
          <div key={i} className={`flex h-12 items-center gap-3 px-3 ${r.you ? "bg-lime" : ""} ${i > 0 ? "border-t-2 border-navy" : ""}`}>
            <span className="w-4 text-center font-black text-navy">{i + 1}</span>
            <span className="grow">{r.you ? <b className="text-lg font-black text-navy">You</b> : <Bar className={`bg-line-strong ${r.name}`} />}</span>
            <Bar className={`${r.you ? "bg-navy" : "bg-royal"} ${r.points}`} />
          </div>
        ))}
      </div>
    </Scene>
  );
}

/** Your own page, with your face on it. */
export function PageScene() {
  return (
    <Scene>
      <div className="relative w-full max-w-[200px] overflow-hidden rounded-2xl border-2 border-navy bg-white text-center">
        <div className="h-14 bg-royal" />
        <span className="mx-auto -mt-10 grid size-20 place-items-center rounded-full border-2 border-navy bg-lime">
          <PlayerFace gender="woman" className="!size-14 !align-middle" />
        </span>
        <p className="mt-1 text-lg font-black leading-tight text-navy">Your name</p>
        <p className="mx-auto mb-4 mt-2 flex w-fit rounded-full bg-royal px-5 py-1.5 text-sm font-black text-white">
          Share
        </p>
      </div>
    </Scene>
  );
}

/** Four levels, yours picked. */
export function LevelScene() {
  return (
    <Scene>
      <div className="grid w-full max-w-[230px] gap-2 text-navy">
        {[1, 2, 3, 4].map((n) => (
          <span key={n} className={`flex h-9 items-center justify-between rounded-full border-2 border-navy px-4 text-xl ${n === 3 ? "bg-royal text-white" : "bg-white"}`}>
            <LevelBalls level={n} />
            {n === 3 && <Icon name="check" />}
          </span>
        ))}
      </div>
    </Scene>
  );
}
