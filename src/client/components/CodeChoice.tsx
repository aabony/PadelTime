import type { CodeVia } from "../../shared/phone";
import { Button } from "./ui";

// WhatsApp first, because typing in that code also proves our reminders reach
// them; a text for anyone who isn't on WhatsApp.

export const SMS_INSTEAD = "No WhatsApp message? Text me instead";

/** Goes inside the form with the number: submitting it means WhatsApp. */
export function SendCodeButtons({ busy, onText }: { busy: boolean; onText: () => void }) {
  return (
    <div className="space-y-2">
      <Button className="w-full" size="lg" type="submit" busy={busy}>
        Get my code on WhatsApp
      </Button>
      <Button className="w-full" size="lg" type="button" variant="outline" disabled={busy} onClick={onText}>
        Text me instead
      </Button>
    </div>
  );
}

export const sentWhere = (via: CodeVia | null): string => (via === "whatsapp" ? "Sent on WhatsApp to" : via === "sms" ? "Texted to" : "Sent to");
