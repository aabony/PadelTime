import type { IconName } from "../../shared/icons";
import { Icon } from "./Icon";

interface Props {
  checked: boolean;
  onChange: (on: boolean) => void;
  note?: string;
}

function Toggle({ icon, label, checked, onChange, note, busy }: Props & { icon: IconName; label: string; busy?: boolean }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-3.5 py-3">
      <input type="checkbox" className="mt-0.5 size-5 accent-royal" checked={checked} disabled={busy} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-bold text-navy">
          <Icon name={icon} /> {label}
        </span>
        <span className="block text-xs text-muted">{note}</span>
      </span>
    </label>
  );
}

/** On: the invite link leaves a request, and nobody is in (or pays) until the organizer says yes. */
export const ApprovalToggle = ({ note = "People ask to join. They get a spot, and see how to pay, once you approve them.", ...rest }: Props) => <Toggle icon="check" label="Approve players first" note={note} {...rest} />;

/** On: asking to join also takes a tap on a link we send on WhatsApp, so we know our messages arrive. */
export const WhatsappToggle = (props: Omit<Props, "note"> & { busy: boolean }) => (
  <Toggle icon="phone" label="Confirm WhatsApp" note="After asking to join, players tap a link we send them on WhatsApp. You see who has confirmed." {...props} />
);
