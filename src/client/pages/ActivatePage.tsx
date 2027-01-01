import { useEffect, useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { activateSteps, isNewcomer } from "../../shared/activate";
import type { UserInfo } from "../../shared/types";
import { ActivateDialog } from "../components/ActivateDialog";
import { ActivateWelcome } from "../components/ActivateWelcome";
import { NightStrip, inviteCode } from "../components/NightStrip";
import { ErrorNote, PageSpinner } from "../components/ui";
import { Api, useLoad } from "../lib/api";
import { authClient } from "../lib/auth";
import { safeNext } from "./ProfilePage";

// The link to send players who have played before: /activate welcomes them back and
// signs them in (ActivateWelcome), asks for whatever their profile lacks, and goes on to `?next=` (a night's join page, or home).
// `required=1` leaves the optional questions for another time.

export function ActivatePage() {
  const { data: session, isPending } = authClient.useSession();
  const [params] = useSearchParams();
  // Once the welcome is up it stays up until they're in: coming back from reading the texted
  // code re-reads the session, and that must not throw away the code screen.
  const [welcome, setWelcome] = useState(false);
  const signedOut = !isPending && !session;
  const forNight = inviteCode(params.get("next")) != null;
  useEffect(() => {
    if (signedOut && !forNight) setWelcome(true);
  }, [signedOut, forNight]);
  // A full page load, so the app starts out signed in.
  if (welcome) return <ActivateWelcome onSignedIn={() => window.location.reload()} />;
  if (isPending) return <PageSpinner />;
  if (!session) {
    if (!forNight) return <PageSpinner />;
    // From a night's link it can be anyone, new people too: the plain sign-in, with the night on top.
    return <Navigate to={`/login?next=${encodeURIComponent(`/activate?${params}`)}`} replace />;
  }
  return <ActivateScreen next={params.get("next")} requiredOnly={params.has("required")} />;
}

function ActivateScreen({ next, requiredOnly }: { next: string | null; requiredOnly: boolean }) {
  const { data, error, loading } = useLoad(() => Api.profile(), []);
  if (loading) return <PageSpinner />;
  if (error || !data) return <ErrorNote message={error ?? "Couldn't load your profile"} />;
  return (
    <div className="min-h-dvh bg-canvas">
      <NightStrip next={next} />
      <Steps user={data.user} next={next} requiredOnly={requiredOnly} />
    </div>
  );
}

function Steps({ user, next, requiredOnly }: { user: UserInfo; next: string | null; requiredOnly: boolean }) {
  const [steps] = useState(() => activateSteps(user, requiredOnly));
  // A full page load, so where they land boots with the new name and profile.
  const leave = () => window.location.replace(safeNext(next, "/app"));
  // Back from the sign-up form with nothing left to confirm.
  if (requiredOnly && steps.length === 0) return <Navigate to={safeNext(next, "/app")} replace />;
  // Someone new fills in the whole form; someone with nothing left to add looks theirs over.
  if (isNewcomer(user) || steps.length === 0) {
    return <Navigate to={`/profile${next ? `?next=${encodeURIComponent(next)}` : ""}`} replace />;
  }
  return <ActivateDialog user={user} steps={steps} onDone={leave} onLater={leave} />;
}
