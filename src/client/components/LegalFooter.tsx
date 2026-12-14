import { Link } from "react-router-dom";
import { LEGAL } from "../../shared/legal";

/** "PadelTime is operated by PartnerArmy, LLC · Terms · Privacy" — on every page that has a footer. */
export function LegalFooter({ className = "" }: { className?: string }) {
  return (
    <p className={`text-center text-xs text-faint ${className}`}>
      {LEGAL.product} is operated by {LEGAL.company} ·{" "}
      <Link to="/terms" className="font-semibold text-muted hover:text-royal">
        Terms
      </Link>{" "}
      ·{" "}
      <Link to="/privacy" className="font-semibold text-muted hover:text-royal">
        Privacy
      </Link>
    </p>
  );
}
