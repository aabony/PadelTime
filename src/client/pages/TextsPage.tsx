import { useState } from "react";
import { Link } from "react-router-dom";
import { Logo } from "../App";
import { GameNotify } from "../components/ExtraQuestions";
import { LegalFooter } from "../components/LegalFooter";
import { Button, ErrorNote, PageSpinner } from "../components/ui";
import type { NotifyChoice } from "../../shared/gameTexts";
import { wantsNews } from "../../shared/gameTexts";
import { realEmail } from "../../shared/phone";
import { Api, useLoad } from "../lib/api";
import { authClient } from "../lib/auth";

// /texts: what the texts about new games are and the switch that turns them on.
// A link to send players, and the public sign-up page the phone carriers check,
// so it has to open, and show the whole agreement, without signing in.

export function TextsPage() {
  const { data: session, isPending } = authClient.useSession();
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-sm items-center px-4 py-3">
          <Logo to="/" />
        </div>
      </header>
      <main className="mx-auto max-w-sm px-4 py-8">
        <h1 className="text-3xl font-black leading-tight tracking-tight text-navy">Be first to hear about new games</h1>
        <p className="mt-2 text-[15px] text-help">When a new BH Padel game opens, we tell you the day, the place and how to save your spot. By SMS it looks like this:</p>
        <p className="mt-5 rounded-2xl rounded-bl-md bg-white p-4 text-[15px] text-navy shadow-sm">
          BH Padel: new game! Social Mexicano, Thu Jan 14 at 8:00 PM. Save your spot: bhpadel.app/join/... Reply STOP to stop.
        </p>
        <div className="mt-6">{isPending ? <PageSpinner /> : session ? <MySwitch /> : <SignedOut />}</div>
        <LegalFooter className="mt-10" />
      </main>
    </div>
  );
}

/** They agree here, then sign in with their number; the switch is theirs to turn on once we know whose it is. */
function SignedOut() {
  const signIn = "/login?next=%2Ftexts";
  return (
    <>
      <GameNotify showAll value={{ gameWhatsapp: null, gameTexts: null, gameEmail: null }} onChange={() => window.location.assign(signIn)} />
      <Link to={signIn} className="mt-5 flex h-12 items-center justify-center rounded-2xl bg-royal font-bold text-white hover:bg-royal-dark">
        Sign in or sign up to choose
      </Link>
    </>
  );
}

function MySwitch() {
  const { data, error, loading } = useLoad(() => Api.profile(), []);
  const [picked, setPicked] = useState<NotifyChoice | null>(null);
  const [saving, setSaving] = useState(false);
  const [resent, setResent] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  if (loading) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load your profile"} />;
  const { gameWhatsapp, gameTexts, gameEmail } = data.user;
  const choice = picked ?? { gameWhatsapp, gameTexts, gameEmail };
  const save = async (next: NotifyChoice) => {
    if (saving) return;
    setSaving(true);
    setProblem(null);
    setPicked(next);
    try {
      await Api.saveAnswers({ gameWhatsapp: next.gameWhatsapp === true, gameTexts: next.gameTexts === true, gameEmail: next.gameEmail === true, asked: ["texts"] });
    } catch (e) {
      setPicked(choice);
      setProblem((e as Error).message);
    } finally {
      setSaving(false);
    }
  };
  /** They picked Email and still have to tap the link we sent. */
  const waiting = choice.gameEmail === true && !data.user.gameEmailConfirmed && realEmail(data.user.email) !== "";
  const resend = () =>
    Api.resendGameEmail().then(
      () => setResent("Sent."),
      (e: Error) => setResent(e.message),
    );
  return (
    <>
      <GameNotify showAll value={choice} email={{ address: realEmail(data.user.email), confirmed: data.user.gameEmailConfirmed }} onChange={(v) => void save(v)} />
      <ErrorNote message={problem} />
      {wantsNews(choice) && !saving && (
        <p className="mt-4 font-bold text-mint-dark" role="status">
          {waiting ? "Saved." : "Saved. You're on the list."}{choice.gameTexts && " If you ever replied STOP to us, text START to that number too."}
        </p>
      )}
      {waiting && !saving && (
        <p className="mt-2 text-[15px] text-help">
          {resent ?? "No email after a minute? Check your spam."}{" "}
          <button type="button" className="font-bold text-royal" onClick={() => void resend()}>
            Send it again
          </button>
        </p>
      )}
      {choice.gameTexts && !data.user.phoneVerified && (
        <p className="mt-2 text-[15px] text-help">
          One more step: <Link to="/activate?required=1&next=%2Ftexts" className="font-bold text-royal">confirm your phone number</Link> so we can text it.
        </p>
      )}
      <Button className="mt-5 w-full" size="lg" variant="subtle" onClick={() => window.location.assign("/app")}>
        Go to my games
      </Button>
    </>
  );
}
