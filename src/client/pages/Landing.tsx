import { Link, Navigate } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Button } from "../components/ui";
import { LegalFooter } from "../components/LegalFooter";
import { NewPartners } from "../components/NewPartners";
import { Logo } from "../App";

// The front door for someone who has never heard of us: who it's for, what a
// night is like, one button. Organizer tools are links in the footer.

const reasons = [
  { title: "Meet new people", text: "You share the court with three other players, and the lineup changes every game." },
  { title: "Friendly and competitive", text: "Everyone's there for a good time. Everyone also wants to win." },
  { title: "Get better at padel", text: "Learn the game and sharpen your skills against all kinds of players." },
  { title: "Mingle with other young professionals", text: "It's as much a night out as a workout." },
];

const behind = [
  { title: "Great players", text: "We bring together players from all around Miami, so you'll get good games." },
  { title: "An app that runs the night", text: "It sets the courts and partners and keeps the standings, even with a big group. You just play." },
  { title: "A game for every level", text: "We mix game formats so new and experienced players can all enjoy the same night." },
];

const night = [
  {
    title: "Sign up",
    text: "Every night has its own link with the date, the place and the spots left. Open it, tap once, and you're in.",
  },
  {
    title: "Meet and play with everyone",
    text: "Games are 6-8 minutes each, and you play with new players each match. Every game moves you closer to your competition bracket! Your phone shows your court and who you're playing with.",
  },
  {
    title: "Mingle between games",
    text: "There are usually more players than spots on court, so you'll sit out a game here and there. That's when you get to know people.",
  },
];

export function Landing() {
  const { data: session, isPending } = authClient.useSession();
  if (!isPending && session) return <Navigate to="/app" replace />;

  return (
    <div className="min-h-dvh bg-canvas">
      <div className="bg-royal text-white">
        <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 pt-5">
          <span className="rounded-full bg-white py-1.5 pl-2 pr-4">
            <Logo to="/" />
          </span>
          <Link to="/login" className="px-2 py-2 font-bold text-white hover:underline">
            Sign in
          </Link>
        </header>

        <div className="mx-auto grid w-full max-w-5xl items-center gap-12 px-5 pb-12 pt-10 md:grid-cols-[1.15fr_1fr] md:gap-16 md:pb-20 md:pt-16">
          <div>
            <h1 className="text-balance text-[42px] font-black leading-[1.05] tracking-tight sm:text-6xl">
              Padel nights for young professionals in Miami
            </h1>
            <p className="mt-5 max-w-md text-lg leading-relaxed">
              Get a good sweat in and meet new people every game. It's mostly singles, and couples are very welcome.
            </p>
            <Link
              to="/register"
              className="mt-8 flex w-full items-center justify-center rounded-full bg-lime px-8 py-4 text-lg font-black text-navy transition-colors hover:bg-lime-dark sm:inline-flex sm:w-auto"
            >
              Join BH Padel
            </Link>
            <p className="mt-3 text-center sm:text-left">No password. We text you a code.</p>
          </div>
          <NewPartners />
        </div>
      </div>

      <main className="mx-auto w-full max-w-5xl px-5 py-14 md:py-20">
        <h2 className="text-3xl font-black tracking-tight text-navy">Why play with us</h2>
        <ul className="mt-6 grid gap-x-10 gap-y-6 md:mt-8 md:grid-cols-2 md:gap-y-9">
          {reasons.map((r) => (
            <li key={r.title}>
              <h3 className="text-balance text-2xl font-black leading-tight tracking-tight text-royal">{r.title}</h3>
              <p className="mt-1.5 text-[17px] leading-relaxed text-ink">{r.text}</p>
            </li>
          ))}
        </ul>
        <div className="mt-8 rounded-3xl bg-navy px-6 py-9 text-center md:mt-12 md:py-14">
          <p className="text-balance text-[34px] font-black leading-[1.08] tracking-tight text-white sm:text-5xl">
            Compete to win prizes and <span className="text-lime">break hearts</span>
          </p>
          <Link
            to="/register"
            className="mt-6 inline-flex w-full max-w-xs items-center justify-center rounded-full bg-lime px-8 py-3.5 text-lg font-black text-navy transition-colors hover:bg-lime-dark"
          >
            Join BH Padel
          </Link>
        </div>

        <h2 className="mt-14 text-3xl font-black md:mt-20 tracking-tight text-navy">How it works</h2>
        <div className="mt-6 grid gap-7 md:grid-cols-3 md:gap-10">
          {night.map((s) => (
            <div key={s.title} className="border-t-2 border-royal pt-4">
              <h3 className="text-xl font-black text-navy">{s.title}</h3>
              <p className="mt-1.5 text-[17px] leading-relaxed text-ink">{s.text}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-14 text-3xl font-black tracking-tight text-navy md:mt-20">What BH Padel does</h2>
        <div className="mt-6 divide-y divide-line rounded-3xl border border-line bg-white px-6 sm:px-8">
          {behind.map((b) => (
            <div key={b.title} className="py-5 md:grid md:grid-cols-[1fr_1.6fr] md:gap-10 md:py-6">
              <h3 className="text-xl font-black text-navy">{b.title}</h3>
              <p className="mt-1 text-[17px] leading-relaxed text-ink md:mt-0">{b.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-14 grid gap-4 md:mt-20 md:grid-cols-2">
          <div className="rounded-3xl bg-lime p-6 text-navy sm:p-8">
            <h2 className="text-2xl font-black tracking-tight">Never played padel?</h2>
            <p className="mt-2 text-[17px] leading-relaxed">
              BH Padel is beginner friendly, and novices are always welcome and encouraged. Want a head start? Take a lesson or two first. And
              if you already play tennis at NTRP 2.5 or higher, you'll be fine.
            </p>
          </div>
          <div className="rounded-3xl border border-line bg-white p-6 sm:p-8">
            <h2 className="text-2xl font-black tracking-tight text-navy">Why "BH"?</h2>
            <p className="mt-2 text-[17px] leading-relaxed text-ink">
              <b className="font-bold text-navy">Baruch Hashem</b> (
              <bdi lang="he" dir="rtl" className="whitespace-nowrap">
                ברוך השם
              </bdi>
              ) is Hebrew for "blessed is the Name". It's how we say "thank G*d": for the game, for the good company, and for whoever you
              end up meeting.
            </p>
          </div>
        </div>

        <div className="mt-14 text-center md:mt-20">
          <h2 className="text-balance text-3xl font-black tracking-tight text-navy">Come play with us</h2>
          <Link to="/register" className="mx-auto mt-5 block sm:max-w-xs">
            <Button size="lg" className="w-full">
              Join BH Padel
            </Button>
          </Link>
        </div>
      </main>

      <footer className="border-t border-line px-5 py-7 text-center text-sm text-muted">
        <p className="flex flex-wrap justify-center gap-x-5 gap-y-1 font-semibold">
          <span>For organizers:</span>
          <Link to="/plan" className="hover:text-royal">
            Night planner
          </Link>
          <Link to="/print" className="hover:text-royal">
            Paper score sheet
          </Link>
          <Link to="/admin" className="hover:text-royal">
            Admin sign in
          </Link>
        </p>
        <LegalFooter className="mt-4" />
      </footer>
    </div>
  );
}
