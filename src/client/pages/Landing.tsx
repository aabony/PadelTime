import { Link, Navigate } from "react-router-dom";
import { authClient } from "../lib/auth";
import { Button } from "../components/ui";
import { LegalFooter } from "../components/LegalFooter";
import { NewPartners } from "../components/NewPartners";
import { Logo } from "../App";

// The front door for someone who has never heard of us: who it's for, what a
// night is like, one button. Organizer tools are links in the footer.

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
              Padel nights for Jewish young professionals in Miami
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
        <h2 className="text-3xl font-black tracking-tight text-navy">How it works</h2>
        <div className="mt-6 grid gap-7 md:grid-cols-3 md:gap-10">
          {night.map((s) => (
            <div key={s.title} className="border-t-2 border-royal pt-4">
              <h3 className="text-xl font-black text-navy">{s.title}</h3>
              <p className="mt-1.5 text-[17px] leading-relaxed text-ink">{s.text}</p>
            </div>
          ))}
        </div>

        <div className="mt-14 grid gap-4 md:mt-20 md:grid-cols-2">
          <div className="rounded-3xl bg-lime p-6 text-navy sm:p-8">
            <h2 className="text-2xl font-black tracking-tight">Never played padel?</h2>
            <p className="mt-2 text-[17px] leading-relaxed">
              We're beginner friendly, and everyone should come play at least once. Some nights have more room for first-timers than others,
              so take a few lessons first and get familiar with the game. Already play tennis at NTRP 2.5 or higher? You'll be fine.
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
