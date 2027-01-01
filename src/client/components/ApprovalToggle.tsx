import { Icon } from "./Icon";

/** On: the invite link leaves a request, and nobody is in (or pays) until the organizer says yes. */
export function ApprovalToggle({ checked, onChange, note }: { checked: boolean; onChange: (on: boolean) => void; note?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line px-3.5 py-3">
      <input type="checkbox" className="mt-0.5 size-5 accent-royal" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-sm font-bold text-navy">
          <Icon name="check" /> Approve players first
        </span>
        <span className="block text-xs text-muted">{note ?? "People ask to join. They get a spot, and see how to pay, once you approve them."}</span>
      </span>
    </label>
  );
}
