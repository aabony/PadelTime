import { Link, useLocation } from "react-router-dom";
import { Api, useLoad } from "../lib/api";
import { listWords, missingProfileFields } from "../../shared/profile";

/**
 * A strip above every signed-in page while required details are missing. It
 * only links to the steps: nothing opens by itself over a night in progress.
 */
export function ProfileNudge() {
  const { data } = useLoad(() => Api.profile(), []);
  const location = useLocation();
  const user = data?.user;
  // The home screen opens the steps by itself.
  if (!user || user.profileComplete || location.pathname === "/app") return null;
  return (
    <Link
      to={`/activate?next=${encodeURIComponent(location.pathname + location.search)}`}
      data-testid="profile-nudge"
      className="mb-5 flex items-center gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-dark"
    >
      <span className="min-w-0 flex-1">
        <b className="block">Activate your profile</b>
        Still missing: {listWords(missingProfileFields(user))}.
      </span>
      <span className="shrink-0 font-bold">Finish →</span>
    </Link>
  );
}
