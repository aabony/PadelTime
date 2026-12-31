import { Link, Navigate } from "react-router-dom";
import { authClient } from "../lib/auth";
import { GlassCourt } from "../components/GlassCourt";
import { LegalFooter } from "../components/LegalFooter";
import { CourtRotation } from "../components/CourtRotation";
import { BaruchHashem, BrokenHeart, CourtScene, MingleScene, Net, SignUpScene } from "../components/LandingArt";
import { PlayerFigure } from "../components/PlayerArt";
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
    Picture: SignUpScene,
    title: "Sign up",
    text: "Every night has its own link with the date, the place and the spots left. Open it, tap once, and you're in.",
  },
  {
    Picture: CourtScene,
    title: "Meet and play with everyone",
    text: "Games are 6-8 minutes each, and you play with new players each match. Every game moves you closer to your competition bracket! Your phone shows your court and who you're playing with.",
  },
  {
    Picture: MingleScene,
    title: "Mingle between games",
    text: "There are usually more players than spots on court, so you'll sit out a game here and there. That's when you get to know people.",
  },
];

const wrap = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const heading = "text-balance text-[34px] font-black leading-[1.05] tracking-tight sm:text-5xl";

/** The one thing this page asks for. Lime on blue, blue on everything else. */
function Join({ lime, className = "" }: { lime?: boolean; className?: string }) {
  return (
    <Link
      to="/register"
      className={`flex w-full items-center justify-center rounded-full px-10 py-4 text-lg font-black transition-colors sm:inline-flex sm:w-auto ${
        lime ? "bg-lime text-navy hover:bg-lime-dark focus-visible:outline-white" : "bg-royal text-white hover:bg-royal-dark focus-visible:outline-navy"
      } focus-visible:outline-3 focus-visible:outline-offset-3 ${className}`}
    >
      Join BH Padel
    </Link>
  );
}

export function Landing() {
  const { data: session, isPending } = authClient.useSession();
  if (!isPending && session) return <Navigate to="/app" replace />;

  return (
    <div className="min-h-dvh bg-canvas">
      <main>
        <section className="relative overflow-hidden bg-royal text-white">
          <Net className="absolute inset-x-0 bottom-0 h-16 md:h-24" />
          <header className={`${wrap} relative flex items-center justify-between pt-5 md:pt-7`}>
            <Link to="/"><img src="/logo-preview.svg" alt="BH Padel" className="h-[25px] w-auto" /></Link>
            <Link to="/login" className="-mr-2 rounded-full px-2 py-2 font-bold hover:underline">
              Sign in
            </Link>
          </header>
          <div className={`${wrap} relative grid md:min-h-[600px] md:grid-cols-[1.1fr_1fr] md:gap-6`}>
            <div className="pt-9 md:self-center md:pb-36 md:pt-12">
              <h1 className="text-[clamp(38px,11.4vw,44px)] font-black leading-[1.02] tracking-tight sm:text-6xl lg:text-[72px]">
                Padel nights for&nbsp;young professionals in&nbsp;Miami
              </h1>
              <p className="mt-5 max-w-md text-balance text-lg leading-relaxed md:text-xl">Get a good sweat in and meet new people every game.</p>
              <Join lime className="mt-7" />
              <p className="mt-3 text-center sm:text-left">No password. We text you a code.</p>
            </div>
            <div className="-mx-1 mt-8 flex items-end justify-center self-end md:mx-0 md:-mr-6 lg:-mr-10 lg:justify-end md:mt-10">
              <PlayerFigure gender="woman" className="w-[51%] md:w-[52%] lg:w-[60%] lg:shrink-0" />
              <PlayerFigure gender="man" className="-ml-[3%] w-[54%] md:w-[56%] lg:w-[64%] lg:shrink-0" />
            </div>
          </div>
        </section>

        <section className={`${wrap} grid gap-12 py-16 md:grid-cols-[1fr_270px] md:gap-16 md:py-24 lg:gap-28`}>
          <div className="flex flex-col">
            <h2 className={`${heading} text-navy`}>Why play with us</h2>
            <ul className="mt-8 flex grow flex-col justify-between gap-8 md:mt-10">
              {reasons.map((r) => (
                <li key={r.title}>
                  <h3 className="text-balance text-[28px] font-black leading-[1.1] tracking-tight text-royal lg:text-[42px]">{r.title}</h3>
                  <p className="mt-2 max-w-[34em] text-pretty text-lg leading-relaxed text-ink">{r.text}</p>
                </li>
              ))}
            </ul>
          </div>
          <CourtRotation className="mx-auto w-full max-w-[270px] md:max-w-none" />
        </section>

        <section className="overflow-hidden bg-lime text-navy">
          <div className={`${wrap} grid items-center gap-8 py-14 md:grid-cols-[1.5fr_1fr] md:gap-12 md:py-20`}>
            <div>
              <h2 className="text-balance text-[52px] font-black leading-[0.98] tracking-tighter sm:text-7xl lg:text-[92px]">
                Compete to win and break hearts
              </h2>
              <Join className="mt-8 hidden md:inline-flex" />
            </div>
            <BrokenHeart className="mx-auto w-full max-w-[250px] md:max-w-none" />
            <Join className="md:hidden" />
          </div>
        </section>

        <section className="bg-white">
          <div className={`${wrap} py-16 md:py-24`}>
            <h2 className={`${heading} text-navy`}>How it works</h2>
            <ol className="mt-8 grid gap-12 md:mt-10 md:grid-cols-3 md:gap-8 lg:gap-10">
              {night.map(({ Picture, title, text }) => (
                <li key={title}>
                  <Picture />
                  <h3 className="mt-5 text-2xl font-black leading-tight tracking-tight text-navy">{title}</h3>
                  <p className="mt-2 text-pretty text-[17px] leading-relaxed text-ink">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="bg-navy text-white">
          <div className={`${wrap} py-16 md:py-24`}>
            <h2 className={heading}>What BH Padel does</h2>
            <ul className="mt-8 grid gap-9 md:mt-10 md:grid-cols-3 md:gap-8 lg:gap-10">
              {behind.map((b) => (
                <li key={b.title}>
                  <h3 className="text-2xl font-black leading-tight tracking-tight text-lime">{b.title}</h3>
                  <p className="mt-2 text-pretty text-[17px] leading-relaxed">{b.text}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={`${wrap} grid gap-14 py-16 md:grid-cols-2 md:gap-16 md:py-24 lg:gap-28`}>
          <div>
            <h2 className={`${heading} text-navy`}>Never played padel?</h2>
            <GlassCourt className="mt-6 h-24 w-auto" />
            <p className="mt-5 text-pretty text-lg leading-relaxed text-ink">
              BH Padel is beginner friendly, and novices are always welcome and encouraged. Want a head start? Take a lesson or two first. And
              if you already play tennis at NTRP 2.5 or higher, you'll be fine.
            </p>
          </div>
          <div>
            <h2 className={`${heading} text-navy`}>Why "BH"?</h2>
            <div className="mt-6 flex h-24 items-center">
              <BaruchHashem className="w-full max-w-[340px] text-royal" />
            </div>
            <p className="mt-5 text-pretty text-lg leading-relaxed text-ink">
              <b className="font-bold text-navy">Baruch Hashem</b> is Hebrew for "blessed is the Name". It's how we say "thank G*d": for the
              game, for the good company, and for whoever you end up meeting.
            </p>
          </div>
        </section>

        <section className="bg-royal text-white">
          <div className={`${wrap} flex flex-col gap-7 py-14 md:flex-row md:items-center md:justify-between md:py-20`}>
            <h2 className="text-balance text-[44px] font-black leading-none tracking-tight sm:text-6xl">Come play with us</h2>
            <Join lime className="shrink-0" />
          </div>
        </section>
      </main>

      <footer className="px-5 py-7 text-center text-sm text-muted">
        <p className="flex flex-wrap justify-center gap-x-5 gap-y-1 font-semibold">
          <span>For organizers:</span>
          <Link to="/plan" className="hover:text-royal">
            Night planner
          </Link>
          <Link to="/print" className="hover:text-royal">
            Paper score sheet
          </Link>
          <Link to="/admin" className="hover:text-royal">
            Organizer sign in
          </Link>
        </p>
        <LegalFooter className="mt-4" />
      </footer>
    </div>
  );
}
