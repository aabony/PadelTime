import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from "react-router-dom";
import { authClient } from "./lib/auth";
import { Avatar, PageSpinner } from "./components/ui";
import { Landing } from "./pages/Landing";
import { AuthPage } from "./pages/AuthPage";
import { Home } from "./pages/Home";
import { SessionPage } from "./pages/SessionPage";
import { JoinPage } from "./pages/JoinPage";
import { PrintSheetPage } from "./pages/PrintSheetPage";
import { PlanPage } from "./pages/PlanPage";
import { ProfilePage } from "./pages/ProfilePage";
import { ActivatePage } from "./pages/ActivatePage";
import { PlayerPage } from "./pages/PlayerPage";
import { PayoutPage } from "./pages/PayoutPage";
import { MembersPage } from "./pages/MembersPage";
import { PrivacyPage, TermsPage } from "./pages/LegalPage";
import { LegalFooter } from "./components/LegalFooter";
import { ProfileNudge } from "./components/ProfileNudge";
import { ownPhoto } from "../shared/photo";
import { firstName } from "./lib/format";

export function Logo({ to = "/app" }: { to?: string }) {
  return (
    <Link to={to} className="flex shrink-0 items-center gap-2 font-black tracking-tight text-navy">
      <img src="/icon.svg" alt="" className="size-8" />
      {/* BH, the Star of David, Padel. The star is drawn: the emoji turns into a purple square on iPhones. */}
      <span className="flex items-center gap-[3px] text-lg">
        BH{" "}
        <svg aria-hidden="true" className="size-[17px] text-royal" viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="10">
          <path d="M50 10L84.64 70L15.36 70ZM50 90L15.36 30L84.64 30Z" />
        </svg>
        <span className="text-royal">Padel</span>
      </span>
    </Link>
  );
}

/** The logo in white and lime, straight on the brand blue: no white box around it. */
export function LogoOnBlue({ to = "/" }: { to?: string }) {
  return (
    <Link to={to} className="flex min-h-11 shrink-0 items-center">
      <img src="/logo-on-blue.svg" alt="BH Padel" width={474} height={63} className="h-[25px] w-auto" />
    </Link>
  );
}

function AppLayout() {
  const { data: session, isPending, isRefetching } = authClient.useSession();
  const location = useLocation();
  const navigate = useNavigate();

  // Never bounce to login while a session read is still in flight.
  if (isPending || (isRefetching && !session)) return <PageSpinner />;
  if (!session) {
    // Keep the query string: the planner hands its setup over as /app?new=1&players=…
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return (
    <div className="min-h-dvh bg-canvas">
      <header className="sticky top-0 z-40 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <Logo />
          <div className="flex min-w-0 items-center gap-1 sm:gap-3">
            <Link
              to={`/profile?next=${encodeURIComponent(location.pathname + location.search)}`}
              className="flex min-w-0 items-center gap-2 text-sm font-semibold text-muted hover:text-navy"
              aria-label="Your profile"
            >
              <Avatar name={session.user.name} photo={ownPhoto(session.user.image)} size="xs" />
              <span className="truncate">{firstName(session.user.name) || "Profile"}</span>
            </Link>
            <button
              className="shrink-0 rounded-full px-3 py-1.5 text-sm font-semibold text-muted hover:bg-line hover:text-navy"
              onClick={async () => {
                await authClient.signOut();
                navigate("/");
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 pb-28">
        <ProfileNudge />
        <Outlet />
        <LegalFooter className="mt-10" />
      </main>
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<AuthPage mode="login" />} />
      <Route path="/register" element={<AuthPage mode="register" />} />
      <Route path="/admin" element={<AuthPage mode="admin" />} />
      <Route path="/profile" element={<ProfilePage />} />
      <Route path="/p/:slug" element={<PlayerPage />} />
      <Route path="/activate" element={<ActivatePage />} />
      <Route path="/join/:code" element={<JoinPage />} />
      {/* The TV board is gone: old board / results links land on the join page, which shows the results. */}
      <Route path="/board/:code" element={<ToJoin />} />
      <Route path="/print" element={<PrintSheetPage />} />
      <Route path="/plan" element={<PlanPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route element={<AppLayout />}>
        <Route path="/app" element={<Home />} />
        <Route path="/app/sessions/:id" element={<SessionPage />} />
        <Route path="/app/members" element={<MembersPage />} />
        <Route path="/app/payout" element={<PayoutPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function ToJoin() {
  const { code = "" } = useParams();
  return <Navigate to={`/join/${code}`} replace />;
}
