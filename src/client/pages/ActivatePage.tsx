import { useState } from "react";
import { Navigate, useSearchParams } from "react-router-dom";
import { activateSteps, isNewcomer } from "../../shared/activate";
import type { UserInfo } from "../../shared/types";
import { ActivateDialog } from "../components/ActivateDialog";
import { NightStrip } from "../components/NightStrip";
import { ErrorNote, PageSpinner } from "../components/ui";
import { Api, useLoad } from "../lib/api";
import { authClient } from "../lib/auth";
import { safeNext } from "./ProfilePage";

// The link to send players: /activate signs them in, asks for whatever their
// profile lacks, and goes on to `?next=` (a night's join page, or home).
// `required=1` leaves the optional questions for another time.

export function ActivatePage() {
  const { data: session, isPending } = authClient.useSession();
  const [params] = useSearchParams();
  if (isPending) return <PageSpinner />;
  if (!session) {
    const here = `/activate${params.size > 0 ? `?${params}` : ""}`;
    return <Navigate to={`/login?next=${encodeURIComponent(here)}`} replace />;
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
