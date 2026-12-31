import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Api } from "../lib/api";
import { Button, Card } from "../components/ui";
import { NightStrip, inviteCode } from "../components/NightStrip";
import { SignInSteps } from "../components/SignInSteps";
import { activateSteps, isNewcomer } from "../../shared/activate";
import { LogoOnBlue } from "../App";
import { safeNext } from "./ProfilePage";

// Passwordless sign-in (SignInSteps): a phone number or an email, then a 6-digit code.
// Accounts are created on the first code; a new player then fills in their profile
// (/profile) before landing where they were headed. /login, /register and /admin share
// this screen; "admin" additionally checks the account is an organizer.

export type AuthMode = "login" | "register" | "admin";

const TITLE: Record<AuthMode, string> = { register: "Sign up", login: "Sign in or sign up", admin: "Organizer sign in" };

export function AuthPage({ mode }: { mode: AuthMode }) {
  /** Signed in at /admin with an account that isn't an organizer: the number or email they used. */
  const [notAdmin, setNotAdmin] = useState<string | null>(null);
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"), "/app");

  // A full page load after sign-in guarantees the app boots with a fresh
  // session read: an in-app navigate can race the cached "no session"
  // state and bounce straight back to login.
  const enter = (to = next) => window.location.replace(to);

  const signedIn = async (who: string) => {
    try {
      const me = await Api.me();
      if (mode === "admin" && !me.user.isOrganizer) return setNotAdmin(who);
      // Headed for the profile already, or home, where the missing steps open by themselves.
      if (activateSteps(me.user, true).length > 0 && !/^\/(activate|profile)(\?|$)/.test(next)) {
        if (isNewcomer(me.user)) return enter(`/profile?next=${encodeURIComponent(next)}`);
        // On the way to a night: only what's required to join it.
        if (next !== "/app") return enter(`/activate?required=1&next=${encodeURIComponent(next)}`);
      }
    } catch {
      // If the profile check itself fails, the home screen asks again.
    }
    enter();
  };

  const forNight = inviteCode(next) != null;
  return (
    <div className="min-h-dvh bg-canvas">
      {forNight ? (
        <NightStrip next={next} />
      ) : (
        <header className="bg-royal py-4">
          <div className="mx-auto flex w-full max-w-sm px-5">
            <LogoOnBlue />
          </div>
        </header>
      )}
      <div className="mx-auto w-full max-w-sm px-5 pb-10 pt-8">
        {notAdmin === null ? (
          <SignInSteps
            onSignedIn={signedIn}
            eyebrow={!forNight && <p className="mb-1 font-bold text-royal">{TITLE[mode]}</p>}
            foot={
              mode === "admin" && (
                <p className="mt-5 text-center text-sm text-help">
                  Just here to play?{" "}
                  <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-royal">
                    Sign in
                  </Link>
                </p>
              )
            }
          />
        ) : (
          <Card>
            <h1 className="mb-1 text-xl font-black text-navy">This account isn't an organizer yet</h1>
            <p className="mb-5 text-sm text-help">
              You're signed in as <span className="font-bold text-navy">{notAdmin}</span>, but that account is a
              player. A BH Padel admin can make you an organizer. You can still join nights and play.
            </p>
            <Button className="w-full" size="lg" onClick={() => enter("/app")}>
              Go to my tournaments
            </Button>
          </Card>
        )}
      </div>
    </div>
  );
}
