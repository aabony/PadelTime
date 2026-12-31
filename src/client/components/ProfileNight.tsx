import { Link } from "react-router-dom";
import { Button, Card, ErrorNote } from "./ui";
import { Logo } from "../App";
import { PlayerFigure } from "./PlayerArt";

// A sign-up night's link (profileNight on the session): not a game. New people sign up,
// members check their profile, and coming back from that puts them on the night's list.

export function ProfileNight({
  code,
  signedIn,
  name,
  done,
  busy,
  error,
  onStart,
}: {
  code: string;
  signedIn: boolean;
  name: string;
  /** Already on the list: they have been through their profile from this link. */
  done: boolean;
  busy: boolean;
  error: string | null;
  onStart: () => void;
}) {
  // Signs people in if needed, then shows what is missing, or the whole profile to look over.
  const profile = `/activate?next=${encodeURIComponent(`/join/${code}`)}`;
  const title = done ? `You're all set${name ? `, ${name}` : ""}` : signedIn ? `${name ? `${name}, check` : "Check"} your profile` : "Sign up or update your profile";
  const text = done
    ? "Your profile is saved. You can change it any time."
    : signedIn
      ? "Make sure your details and level are right, then save. It takes a minute."
      : "New here? Sign up in a minute. Already a member? Sign in and check that your details and level are right.";
  return (
    <div className="min-h-dvh bg-canvas pb-10">
      <div className="bg-royal px-6 pt-8 text-center text-white">
        <div className="inline-flex rounded-full bg-white px-3 py-1.5">
          <Logo to="/" />
        </div>
        <h1 className="mx-auto mt-6 max-w-sm text-[34px] font-black leading-[1.08] tracking-tight">{title}</h1>
        <div className="mt-5 flex items-end justify-center gap-2">
          <PlayerFigure gender="woman" className="h-36 w-auto" />
          <PlayerFigure gender="man" className="h-36 w-auto" />
        </div>
      </div>
      <div className="mx-auto max-w-lg space-y-4 px-5 pt-5">
        <Card>
          <p className="text-[17px] text-ink">{text}</p>
        </Card>
        <ErrorNote message={error} />
        {done ? (
          <>
            <Link to="/app" className="block">
              <Button className="w-full" size="lg">
                Open BH Padel
              </Button>
            </Link>
            <Link to={profile} className="block py-2 text-center font-bold text-royal hover:text-royal-dark">
              Change my profile
            </Link>
          </>
        ) : (
          <Link to={profile} className="block" onClick={onStart}>
            <Button className="w-full" size="lg" busy={busy}>
              {signedIn ? "Check my profile" : "Get started"}
            </Button>
          </Link>
        )}
      </div>
    </div>
  );
}
