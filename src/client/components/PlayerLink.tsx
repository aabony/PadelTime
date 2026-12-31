import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { cls } from "./ui";

/** A player's name that opens their profile. Plain text for a guest, who has none, and for a visitor who isn't signed in. */
export function PlayerLink({ page, children, className }: { page?: string | null; children: ReactNode; className?: string }) {
  if (!page) return <span className={className}>{children}</span>;
  return (
    <Link to={page} className={cls("underline decoration-line-strong decoration-1 underline-offset-4 hover:text-royal hover:decoration-royal", className)}>
      {children}
    </Link>
  );
}
