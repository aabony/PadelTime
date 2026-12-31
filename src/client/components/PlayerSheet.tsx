import { genderMeta } from "../../shared/genders";
import { NEWBIE, isNewbie } from "../../shared/levels";
import { formatPhone, normalizePhone } from "../../shared/phone";
import type { Gender } from "../../shared/genders";
import type { PlayerRow } from "../../shared/types";
import { GenderToggle } from "./GenderSelect";
import { Icon } from "./Icon";
import { LevelToggle } from "./LevelSelect";
import { PlayerFace } from "./PlayerArt";
import { Link } from "react-router-dom";
import { Modal } from "./ui";

/**
 * The small man or woman beside the photo. When it isn't set, the organizer gets an amber "?" to tap,
 * because it decides mixed pairs and what the player pays. Everyone else sees a gap, so names line up.
 */
export function GenderMark({ gender, name, onSet }: { gender: Gender | null; name: string; onSet?: () => void }) {
  const label = genderMeta(gender)?.label;
  return (
    <span className="-ml-1 flex w-5 shrink-0 justify-center text-sm leading-none" title={label}>
      {gender ? (
        <PlayerFace gender={gender} label={label} />
      ) : (
        onSet && (
          <button
            type="button"
            aria-label={`Set gender for ${name}`}
            title="Gender not set"
            onClick={onSet}
            className="relative size-5 rounded-full bg-amber-soft text-xs font-black text-amber-dark after:absolute after:-inset-x-1.5 after:-inset-y-3"
          >
            ?
          </button>
        )
      )}
    </span>
  );
}

/** Organizer only, opened by tapping a player's name: what used to crowd every row. */
export function PlayerSheet({
  p,
  busy,
  onClose,
  onGender,
  onLevel,
}: {
  p: PlayerRow;
  busy: boolean;
  onClose: () => void;
  onGender: (gender: Gender | null) => void;
  onLevel: (level: number | null) => void;
}) {
  const newbie = p.newbie || isNewbie(p.level);
  return (
    <Modal open sheet onClose={onClose} title={p.name}>
      <div className="space-y-5">
        <GenderToggle value={p.gender} busy={busy} onChange={onGender} />
        <LevelToggle layout="grid" value={newbie ? NEWBIE : p.level} busy={busy} onChange={onLevel} />
        {(p.phone || p.page || p.playtomicLevel != null) && (
          <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted">
            {p.phone && (
              <a href={`tel:${normalizePhone(p.phone)}`} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-royal">
                <Icon name="phone" /> {formatPhone(p.phone)}
              </a>
            )}
            {p.page && (
              <Link to={p.page} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-royal">
                <Icon name="trophy" /> See profile
              </Link>
            )}
            {p.playtomicLevel != null && <span>Playtomic {p.playtomicLevel.toFixed(1)}</span>}
          </p>
        )}
      </div>
    </Modal>
  );
}
