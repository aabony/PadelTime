import { Link } from "react-router-dom";
import { LogoOnBlue } from "../App";
import { LevelScene, PageScene, PointsScene } from "./ActivateArt";
import { Net, SignUpScene } from "./LandingArt";
import { LegalFooter } from "./LegalFooter";
import { PlayerFigure } from "./PlayerArt";
import { SignInSteps } from "./SignInSteps";
import { Card } from "./ui";

const waiting = [
  { Picture: SignUpScene, title: "Sign up for BH Padel games", text: "Every open night is in one place. Pick the one you want to play." },
  { Picture: PointsScene, title: "Your points", text: "See your points won, your games played and how many of them you won." },
  { Picture: PageScene, title: "Your player page", text: "Add your photo, look back at your nights and share your page with friends." },
  { Picture: LevelScene, title: "Your level", text: "Tell us how you play, and the organizer can put you in games that fit." },
];

/** /activate for someone signed out: they've played with us before, and this is where their profile becomes theirs. */
export function ActivateWelcome({ onSignedIn }: { onSignedIn: () => void }) {
  return (
    <div className="min-h-dvh bg-canvas">
      <main>
        <section className="relative overflow-hidden bg-royal pb-9 text-white md:pb-0">
          <Net className="absolute inset-x-0 bottom-0 h-20 md:h-24" />
          <div className="relative mx-auto w-full max-w-6xl px-5 sm:px-8">
            <header className="pt-3 md:pt-5">
              <LogoOnBlue />
            </header>
            <div className="mx-auto max-w-lg md:mx-0 md:max-w-[50%] md:pr-6">
              <p className="mt-4 text-lg font-black text-lime md:mt-12 md:text-2xl">Welcome back</p>
              <h1 className="text-balance text-[36px] font-black leading-[1.02] tracking-tight md:text-6xl">Activate your player profile</h1>
              <p className="mt-3 text-balance text-[17px] leading-snug md:mt-5 md:text-xl md:leading-relaxed">
                You've played with us before, so your profile is already started. Now make it yours.
              </p>
              <div className="mt-3 flex items-end justify-center gap-2 md:mt-6 md:justify-start" aria-hidden="true">
                <PlayerFigure gender="woman" className="h-32 w-auto md:h-72" />
                <PlayerFigure gender="man" className="h-32 w-auto md:h-72" />
              </div>
            </div>
          </div>
        </section>

        {/* On a computer the card sits beside the words, on the blue. */}
        <div className="relative mx-auto -mt-9 w-full max-w-lg px-3 md:absolute md:inset-x-0 md:top-28 md:mt-0 md:max-w-6xl md:px-8">
          <div className="md:ml-auto md:w-[400px]">
            <Card className="shadow-lg">
              <SignInSteps compact returning onSignedIn={onSignedIn} />
            </Card>
            <p className="mt-3 text-center text-[15px] text-help md:hidden">
              <NewHere />
            </p>
          </div>
        </div>

        <section className="mx-auto w-full max-w-6xl px-5 pb-14 pt-10 sm:px-8 md:py-20">
          <h2 className="text-balance text-[34px] font-black leading-[1.05] tracking-tight text-navy md:text-5xl">What's waiting for you</h2>
          <ul className="mt-7 grid gap-10 md:mt-10 md:grid-cols-2 md:gap-8 lg:grid-cols-4 lg:gap-6">
            {waiting.map(({ Picture, title, text }) => (
              <li key={title}>
                <Picture />
                <h3 className="mt-4 text-2xl font-black leading-tight tracking-tight text-navy">{title}</h3>
                <p className="mt-1.5 text-pretty text-[17px] leading-relaxed text-ink">{text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-12 hidden text-center text-[17px] text-help md:block">
            <NewHere />
          </p>
        </section>
      </main>
      <footer className="px-5 pb-8">
        <LegalFooter />
      </footer>
    </div>
  );
}

function NewHere() {
  return (
    <>
      Never played with us?{" "}
      <Link to="/register" className="inline-flex min-h-11 items-center font-bold text-royal">
        Sign up here
      </Link>
    </>
  );
}
