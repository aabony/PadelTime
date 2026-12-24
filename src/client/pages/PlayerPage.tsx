import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Logo } from "../App";
import { ask } from "../components/Ask";
import { Icon, Medal } from "../components/Icon";
import { LevelBalls, PlayerFigure } from "../components/PlayerArt";
import { Avatar, Button, ErrorNote, PageSpinner, cls } from "../components/ui";
import { Api, useLoad } from "../lib/api";
import { dateParts, fmtTimeRange, plural } from "../lib/format";
import { shareLink } from "../lib/share";
import { levelMeta } from "../../shared/levels";
import { ordinal, winPercent } from "../../shared/playerPage";
import type { PastNight, PlayerPage as Page, UpcomingNight } from "../../shared/playerPage";

// A player's own page (/p/andrew-3f9c0a71b2de): their level, numbers and nights, on a link they can share.

export function PlayerPage() {
  const { slug = "" } = useParams();
  const { data, error, loading } = useLoad(() => Api.playerPage(slug), [slug]);
  if (loading) return <PageSpinner />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-sm space-y-5 px-5 pt-16 text-center">
        <div className="flex justify-center">
          <Logo to="/" />
        </div>
        <ErrorNote message={error ?? "Couldn't load this page"} />
        <p className="text-help">The link may have been changed. Ask the player for their new one.</p>
      </div>
    );
  }
  return <PlayerScreen p={data} />;
}

function PlayerScreen({ p }: { p: Page }) {
  const level = levelMeta(p.level);
  const you = p.viewer === "you";
  useEffect(() => {
    const before = document.title;
    document.title = `${p.name} · BH Padel`;
    return () => {
      document.title = before;
    };
  }, [p.name]);

  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="overflow-hidden bg-royal px-5 pt-6 text-white">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-3">
            <div className="inline-flex rounded-full bg-white px-3 py-1.5">
              <Logo to={p.viewer === "signed-out" ? "/" : "/app"} />
            </div>
            {you && (
              <Link to={`/profile?next=${encodeURIComponent(p.path)}`} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-white">
                <Icon name="edit" /> Edit
              </Link>
            )}
          </div>
          <div className="mt-5 flex items-end gap-3">
            <div className="min-w-0 flex-1 pb-20">
              <h1 className="break-words text-[40px] font-black leading-none tracking-tight">{p.name}</h1>
              {level ? (
                <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-lime px-4 py-2 text-lg font-black leading-none text-navy">
                  <LevelBalls level={level.value} /> {level.label}
                </p>
              ) : (
                you && (
                  <Link to={`/profile?next=${encodeURIComponent(p.path)}`} className="mt-4 inline-flex rounded-full bg-white px-4 py-2 font-bold text-royal">
                    Add your level
                  </Link>
                )
              )}
            </div>
            {p.photo ? (
              <Avatar name={p.name} photo={p.photo} size="fill" className="mb-20 size-28! border-4 border-white" />
            ) : p.gender ? (
              <PlayerFigure gender={p.gender} className="-mr-3 mb-9 h-36 w-auto" />
            ) : null}
          </div>
        </div>
      </div>

      <div className="relative mx-auto -mt-14 max-w-lg space-y-7 px-4">
        <div className="space-y-3">
          <Stats p={p} />
          {you && <ShareBox p={p} />}
        </div>
        <Upcoming p={p} />
        <Past p={p} />
        {p.viewer === "signed-out" && (
          <div className="rounded-3xl bg-navy px-5 py-6 text-center text-white">
            <p className="text-xl font-black">Want to play too?</p>
            <p className="mt-1 text-[15px]">Padel nights for Jewish young professionals in Miami.</p>
            <Link to="/" className="mt-4 inline-flex rounded-full bg-lime px-6 py-3 font-black text-navy">
              See how it works
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}

function Stats({ p }: { p: Page }) {
  const s = p.stats;
  const cells: [string, ReactNode][] = [
    ["Points won", s.points],
    ["Games played", s.games],
    ["Games won", s.games > 0 ? `${winPercent(s)}%` : "–"],
  ];
  return (
    <div className="rounded-3xl border border-line bg-white px-4 py-5">
      <dl className="grid grid-cols-3 divide-x divide-line text-center">
        {cells.map(([label, value]) => (
          <div key={label} className="flex flex-col-reverse px-1">
            <dt className="mt-1 text-sm text-help">{label}</dt>
            <dd className="tabular text-[32px] font-black leading-none tracking-tight text-navy">{value}</dd>
          </div>
        ))}
      </dl>
      {s.games > 0 && (
        <p className="tabular mt-4 border-t border-line pt-3 text-center text-[15px] text-ink">
          {plural(s.wins, "win")}, {s.losses} {s.losses === 1 ? "loss" : "losses"}
          {s.ties > 0 && `, ${plural(s.ties, "tie")}`} over {plural(s.nights, "night")}
          {s.ties > 0 && <span className="block text-sm text-help">A tie counts as a game played, not a game won.</span>}
        </p>
      )}
    </div>
  );
}

/** Only on your own page: share it, and what others get to see. */
function ShareBox({ p }: { p: Page }) {
  const navigate = useNavigate();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const share = async () => setCopied(await shareLink({ title: "My BH Padel page", text: "My BH Padel page:", url: window.location.origin + p.path }));
  const newLink = async () => {
    const yes = await ask({
      title: "Get a new link?",
      body: "The link you have now stops working for everyone you sent it to.",
      yes: "Get a new link",
      danger: true,
    });
    if (!yes) return;
    setError(null);
    try {
      navigate((await Api.newPageLink()).path, { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <div className="rounded-3xl border border-line bg-white p-5">
      <Button className="w-full" size="lg" onClick={() => void share()}>
        {copied ? "Link copied" : "Share my page"}
      </Button>
      <p className="mt-3 text-[15px] text-ink">
        Anyone with your link sees your level, numbers and past nights. Only signed-in members see where you're playing next, and only people from your nights see your photo.
      </p>
      <button type="button" className="mt-2 min-h-11 font-bold text-royal hover:text-royal-dark" onClick={() => void newLink()}>
        Get a new link
      </button>
      <ErrorNote message={error} />
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-3 px-1 text-xl font-black text-navy">{title}</h2>
      {children}
    </section>
  );
}

const listCls = "overflow-hidden rounded-3xl border border-line bg-white";

/** A night in a list: its date, and a link to it when the viewer was on it too. */
function NightRow({ startsAt, code, children, end }: { startsAt: number | null; code: string | null; children: ReactNode; end?: ReactNode }) {
  const d = dateParts(startsAt);
  const row = (
    <>
      <span className="w-12 shrink-0 text-center text-royal">
        {d ? (
          <>
            <span className="block text-xs font-bold">{d.month}</span>
            <span className="tabular block text-2xl font-black leading-none">{d.day}</span>
          </>
        ) : (
          <span className="text-sm font-bold">TBD</span>
        )}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      {end}
    </>
  );
  const box = "flex items-center gap-3 px-4 py-3.5";
  return (
    <li className="border-t border-line first:border-t-0">
      {code ? (
        <Link to={`/join/${code}`} className={cls(box, "hover:bg-canvas")}>
          {row}
        </Link>
      ) : (
        <div className={box}>{row}</div>
      )}
    </li>
  );
}

function Upcoming({ p }: { p: Page }) {
  if (!p.upcoming) {
    if (p.upcomingCount === 0) return null;
    const unfinished = p.viewer === "unfinished";
    return (
      <Section title="Upcoming nights">
        <div className="rounded-3xl border border-line bg-white p-5">
          <p className="text-[17px] text-ink">
            {p.name} is signed up for {plural(p.upcomingCount, "night")}. {unfinished ? "Finish your profile" : "Sign in"} to see {p.upcomingCount === 1 ? "it" : "them"}.
          </p>
          <Link to={`${unfinished ? "/activate" : "/login"}?next=${encodeURIComponent(p.path)}`} className="mt-4 block">
            <Button variant="outline" size="lg" className="w-full">
              {unfinished ? "Finish my profile" : "Sign in"}
            </Button>
          </Link>
        </div>
      </Section>
    );
  }
  return (
    <Section title="Upcoming nights">
      {p.upcoming.length === 0 ? (
        <p className="rounded-3xl border border-line bg-white p-5 text-[15px] text-help">
          {p.viewer === "you" ? "You're not signed up for a night yet. Open a night's link to save your spot." : "Not signed up for a night right now."}
        </p>
      ) : (
        <ul className={listCls}>
          {p.upcoming.map((n) => (
            <UpcomingRow key={n.id} n={n} />
          ))}
        </ul>
      )}
    </Section>
  );
}

function UpcomingRow({ n }: { n: UpcomingNight }) {
  return (
    <NightRow startsAt={n.startsAt} code={n.code} end={n.code && <span className="text-xl text-faint">›</span>}>
      <span className="block text-[17px] font-extrabold leading-snug text-navy">{n.name}</span>
      <span className="block text-sm text-help">{fmtTimeRange(n.startsAt, n.durationMin)}</span>
      {n.venue && <span className="block text-sm text-help">{n.venue}</span>}
      {(n.live || n.waitlist) && <span className={cls("block text-sm font-bold", n.waitlist ? "text-amber-dark" : "text-mint-dark")}>{n.waitlist ? "On the waitlist" : "Playing now"}</span>}
    </NightRow>
  );
}

const SHOWN = 6;

function Past({ p }: { p: Page }) {
  const [all, setAll] = useState(false);
  const shown = all ? p.past : p.past.slice(0, SHOWN);
  return (
    <Section title="Past nights">
      {p.past.length === 0 ? (
        <p className="rounded-3xl border border-line bg-white p-5 text-[15px] text-help">
          {p.viewer === "you" ? "Your results show up here after your first night." : "No games played yet."}
        </p>
      ) : (
        <>
          <ul className={listCls}>
            {shown.map((n) => (
              <PastRow key={n.id} n={n} />
            ))}
          </ul>
          {p.past.length > shown.length && (
            <Button variant="outline" className="mt-3 w-full" onClick={() => setAll(true)}>
              Show all {p.past.length} nights
            </Button>
          )}
        </>
      )}
    </Section>
  );
}

const TABLE = { all: "", teams: " teams", beginner: " on the beginner court" };

function PastRow({ n }: { n: PastNight }) {
  const place = n.place;
  return (
    <NightRow
      startsAt={n.startsAt}
      code={n.code}
      end={
        <span className="tabular shrink-0 text-right text-xl font-black leading-none text-navy">
          {n.points}
          <span className="block pt-0.5 text-xs font-semibold text-help">points</span>
        </span>
      }
    >
      <span className="block text-[17px] font-extrabold leading-snug text-navy">{n.name}</span>
      <span className="tabular block text-sm text-help">
        {plural(n.games, "game")}, {n.wins} won
        {n.ties > 0 && `, ${n.ties} tied`}
      </span>
      {place && (
        <span className="mt-0.5 flex items-center gap-1.5 text-sm font-bold text-navy">
          {place.rank <= 3 && <Medal place={place.rank as 1 | 2 | 3} />}
          {ordinal(place.rank)} of {place.of}
          {TABLE[place.table]}
        </span>
      )}
    </NightRow>
  );
}
