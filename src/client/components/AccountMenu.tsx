import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import type { IconName } from "../../shared/icons";
import { Api, useLoad } from "../lib/api";
import { authClient } from "../lib/auth";
import { firstName } from "../lib/format";
import { ownPhoto } from "../../shared/photo";
import { Icon } from "./Icon";
import { Avatar } from "./ui";

const ROW = "flex min-h-12 w-full items-center gap-3 px-4 text-left font-bold text-navy hover:bg-canvas";

/** The top bar's menu: everything that is about the person, not about a night. */
export function AccountMenu({ user }: { user: { name: string; image?: string | null } }) {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  const { data: me } = useLoad(() => Api.me(), []);
  const { data: page } = useLoad(() => Api.myPage(), []);
  const here = encodeURIComponent(location.pathname + location.search);

  useEffect(() => setOpen(false), [location.pathname, location.search]);
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open]);

  const links: { to: string; icon: IconName; label: string }[] = [
    ...(page ? [{ to: page.path, icon: "profile" as const, label: "My profile" }] : []),
    { to: `/profile?next=${here}`, icon: "edit", label: "Edit my details" },
    { to: "/app/notifications", icon: "bell", label: "Notifications" },
    ...(me?.user.isOrganizer ? [{ to: `/app/payout?next=${here}`, icon: "pay" as const, label: "Payment Settings" }] : []),
    ...(me?.user.isOrganizer ? [{ to: "/app/reminders", icon: "clock" as const, label: "Reminders" }] : []),
    ...(me?.user.isAdmin ? [{ to: "/app/members", icon: "members" as const, label: "Members" }] : []),
  ];

  return (
    <div className="relative min-w-0">
      <button
        className="flex min-h-11 min-w-0 max-w-full items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-3 text-sm font-bold text-navy hover:bg-canvas"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Menu"
        onClick={() => setOpen(!open)}
      >
        <Avatar name={user.name} photo={ownPhoto(user.image)} size="xs" />
        <span className="truncate">{firstName(user.name) || "Menu"}</span>
        <Icon name={open ? "up" : "down"} className="shrink-0 text-muted" />
      </button>
      {open && (
        <>
          {/* A tap anywhere else closes it. */}
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-line bg-white py-1.5 shadow-[0_18px_40px_-16px_rgba(16,29,53,0.35)]">
            {links.map((x) => (
              <Link key={x.label} role="menuitem" to={x.to} className={ROW} onClick={() => setOpen(false)}>
                <Icon name={x.icon} className="text-lg text-royal" /> {x.label}
              </Link>
            ))}
            <button
              role="menuitem"
              className={`${ROW} mt-1.5 border-t border-line text-muted`}
              onClick={async () => {
                await authClient.signOut();
                navigate("/");
              }}
            >
              <Icon name="signout" className="text-lg" /> Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}
