import { genderMeta } from "../../shared/genders";
import { NEWBIE, isNewbie } from "../../shared/levels";
import { formatPhone, normalizePhone } from "../../shared/phone";
import type { Gender } from "../../shared/genders";
import type { PlayerRow } from "../../shared/types";
import { GenderToggle } from "./GenderSelect";
import { Icon } from "./Icon";
import { LevelToggle } from "./LevelSelect";
import { PlayerFace } from "./PlayerArt";
import { Modal } from "./ui";

/** Woman or man, small, beside the photo. The organizer sees "?" when it isn't set, since it decides pairs and price. */
export function GenderMark({ gender, askIfMissing = false }: { gender: Gender | null; askIfMissing?: boolean }) {
  const meta = genderMeta(gender);
  if (!meta && !askIfMissing) return null;
  return (
    <span className="-ml-1 flex w-5 shrink-0 justify-center text-sm font-bold leading-none text-muted" title={meta?.label ?? "Woman or man not set"}>
      {meta ? <PlayerFace gender={meta.value} label={meta.label} /> : <span aria-label="Woman or man not set">?</span>}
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
        {(p.phone || p.playtomicLevel != null) && (
          <p className="flex flex-wrap items-center gap-x-4 text-sm text-muted">
            {p.phone && (
              <a href={`tel:${normalizePhone(p.phone)}`} className="inline-flex min-h-11 items-center gap-1.5 font-bold text-royal">
                <Icon name="phone" /> {formatPhone(p.phone)}
              </a>
            )}
            {p.playtomicLevel != null && <span>Playtomic {p.playtomicLevel.toFixed(1)}</span>}
          </p>
        )}
      </div>
    </Modal>
  );
}
