import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Logo, LogoOnBlue } from "../App";
import { Icon, Medal } from "../components/Icon";
import { LevelBalls, PlayerFigure } from "../components/PlayerArt";
import { Avatar, Button, ErrorNote, PageSpinner, cls } from "../components/ui";
import { Api, useLoad } from "../lib/api";
import { dateParts, fmtTimeRange, plural } from "../lib/format";
import { shareLink } from "../lib/share";
import type { ApiError } from "../lib/api";
import { birthdayText } from "../../shared/birthday";
import { levelMeta } from "../../shared/levels";
import { ordinal, winPercent } from "../../shared/playerPage";
import type { PastNight, PlayerPage as Page, PublicPage, UpcomingNight } from "../../shared/playerPage";

// A player's profile (/p/andrew-3f9c0a71b2de): who they are, their numbers and nights, for signed-in players.

export function PlayerPage() {
  const { slug = "" } = useParams();
  const { data, error, loading } = useLoad(
    () =>
      Api.playerPage(slug).catch((e: ApiError) => {
        if (e.status === 403) return "finish" as const;
        throw e;
      }),
    [slug],
  );
  if (loading) return <PageSpinner />;
  // Profiles are for players with one of their own: finish it, and come straight back here.
  if (data === "finish") return <Navigate to={`/activate?next=${encodeURIComponent(`/p/${slug}`)}`} replace />;
  if (error || !data) {
    return (
      <div className="mx-auto max-w-sm space-y-5 px-5 pt-16 text-center">
        <div className="flex justify-center">
          <Logo to="/" />
        </div>
        <ErrorNote message={error ?? "Couldn't load this profile"} />
      </div>
    );
  }
  return data.viewer === "public" ? <PublicScreen p={data} /> : <PlayerScreen p={data} />;
}

/** Signed out: their face, their name, their scoring, the way in, and the nights they played. The rest is for members. */
function PublicScreen({ p }: { p: PublicPage }) {
  useTitle(p.name);
  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="bg-royal px-5 pb-24 pt-6 text-white">
        <div className="mx-auto max-w-lg">
          <LogoOnBlue to="/" />
          <div className="mt-8 flex flex-col items-center text-center">
            <Avatar name={p.name} photo={p.photo} size="fill" className="size-40! border-4 border-white text-5xl!" />
            <h1 className="mt-5 max-w-full break-words text-[40px] font-black leading-none tracking-tight">{p.name}</h1>
          </div>
        </div>
      </div>
      <div className="relative mx-auto -mt-14 max-w-lg space-y-5 px-4">
        <Stats p={p} />
        <Link to="/register" className="flex min-h-16 w-full items-center justify-center rounded-full bg-lime text-2xl font-black text-navy shadow-sm hover:brightness-95">
          JOIN ME
        </Link>
        <p className="text-center text-[15px] text-help">Padel nights for young professionals in Miami.</p>
        <p className="text-center text-[15px] text-ink">
          Already a member?{" "}
          <Link to={`/login?next=${encodeURIComponent(p.path)}`} className="inline-flex min-h-11 items-center font-bold text-royal">
            Sign in to see the full profile
          </Link>
        </p>
        {p.past.length > 0 && <Past p={p} />}
      </div>
    </div>
  );
}

function useTitle(name: string) {
  useEffect(() => {
    const before = document.title;
    document.title = `${name} · BH Padel`;
    return () => {
      document.title = before;
    };
  }, [name]);
}

function PlayerScreen({ p }: { p: Page }) {
  const level = levelMeta(p.level);
  const you = p.viewer === "you";
  useTitle(p.name);

  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="overflow-hidden bg-royal px-5 pt-6 text-white">
        <div className="mx-auto max-w-lg">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1">
              <BackButton />
              <LogoOnBlue to="/app" />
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
              <About p={p} />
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
      </div>
    </div>
  );
}

/** Back to the list a name was tapped in. Not there when the link was opened by itself. */
function BackButton() {
  const navigate = useNavigate();
  if (useLocation().key === "default") return null;
  return (
    <button type="button" aria-label="Back" className="-ml-3 flex size-11 items-center justify-center text-2xl" onClick={() => navigate(-1)}>
      <Icon name="back" />
    </button>
  );
}

/** Birthday without the year, star sign and Instagram: whatever this player lets others see. */
function About({ p }: { p: Page }) {
  if (!p.birthday && !p.instagram) return null;
  const hidden = (shown: boolean | undefined) => shown === false && <span className="block text-sm font-medium">Hidden from other players</span>;
  return (
    <ul className="mt-4 space-y-2 text-[17px] font-bold">
      {p.birthday && (
        <li className="flex items-start gap-2">
          <Icon name="cake" className="mt-1 shrink-0" />
          <span>
            {birthdayText(p.birthday)}, {p.birthday.sign}
            {hidden(p.shows?.birthday)}
          </span>
        </li>
      )}
      {p.instagram && (
        <li className="flex items-start gap-2">
          <Icon name="instagram" className="mt-1 shrink-0" />
          <span className="min-w-0">
            <a href={`https://www.instagram.com/${p.instagram}/`} target="_blank" rel="noreferrer" className="break-all underline underline-offset-4">
              @{p.instagram}
            </a>
            {hidden(p.shows?.instagram)}
          </span>
        </li>
      )}
    </ul>
  );
}

function Stats({ p }: { p: Pick<Page, "stats"> }) {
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
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  const share = async () => setCopied(await shareLink({ title: "My BH Padel profile", text: "My BH Padel profile:", url: window.location.origin + p.path }));
  return (
    <div className="rounded-3xl border border-line bg-white p-5">
      <Button className="w-full" size="lg" onClick={() => void share()}>
        {copied ? "Link copied" : "Share my profile"}
      </Button>
      <p className="mt-3 text-[15px] text-ink">
        Members see your whole profile. Anyone else with your link sees your first name, last initial, scoring and past nights{p.shows?.publicPhoto ? ", with your photo" : ""}, and a button to join.
      </p>
      <Link to={`/profile?next=${encodeURIComponent(p.path)}`} className="mt-2 inline-flex min-h-11 items-center font-bold text-royal hover:text-royal-dark">
        Change what others see
      </Link>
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

function Past({ p }: { p: Pick<Page, "past"> & { viewer: string } }) {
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
