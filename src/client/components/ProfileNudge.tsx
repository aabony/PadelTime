import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Api, useLoad } from "../lib/api";
import { listWords, missingProfileFields } from "../../shared/profile";

const DISMISSED = "bhpadel.photoNudge";

function wasDismissed(userId: string): boolean {
  try {
    return localStorage.getItem(DISMISSED) === userId;
  } catch {
    return false; // storage is blocked: just show it
  }
}

/**
 * A strip above every signed-in page for a player whose profile needs
 * something: missing details (stays until they're in), or just a photo (can be
 * closed for good on this device).
 */
export function ProfileNudge() {
  const { data } = useLoad(() => Api.profile(), []);
  const [closed, setClosed] = useState(false);
  const location = useLocation();
  const user = data?.user;
  if (!user || closed) return null;
  const to = `/profile?next=${encodeURIComponent(location.pathname + location.search)}`;

  if (!user.profileComplete) {
    // The home screen sends them straight to the form.
    if (location.pathname === "/app") return null;
    return (
      <Link to={to} data-testid="profile-nudge" className="mb-5 flex items-center gap-3 rounded-2xl bg-amber-soft px-4 py-3 text-sm text-amber-dark">
        <span className="min-w-0 flex-1">
          <b className="block">Finish your profile</b>
          Still missing: {listWords(missingProfileFields(user))}.
        </span>
        <span className="shrink-0 font-bold">Finish →</span>
      </Link>
    );
  }
  if (user.photo || wasDismissed(user.id)) return null;
  return (
    <div data-testid="photo-nudge" className="mb-5 flex items-center gap-1 rounded-2xl bg-royal-soft py-1.5 pl-4 pr-2 text-sm">
      <Link to={to} className="min-w-0 flex-1 py-1.5 font-semibold text-royal">
        Add your photo so players know you →
      </Link>
      <button
        type="button"
        aria-label="Don't ask again"
        className="flex size-9 shrink-0 items-center justify-center rounded-full text-lg text-muted hover:bg-white"
        onClick={() => {
          setClosed(true);
          try {
            localStorage.setItem(DISMISSED, user.id);
          } catch {
            // closed for this visit
          }
        }}
      >
        ×
      </button>
    </div>
  );
}
