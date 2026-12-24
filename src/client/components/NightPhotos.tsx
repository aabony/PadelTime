import { useEffect, useRef, useState } from "react";
import { Api, usePoll } from "../lib/api";
import { CANT_READ, openImage, toJpeg } from "../lib/image";
import { firstName, plural } from "../lib/format";
import { NIGHT_PHOTO_SIZE, NIGHT_THUMB_SIZE, fitWithin, nightPhotoUrl } from "../../shared/nightPhotos";
import type { NightPhoto } from "../../shared/nightPhotos";
import { ask } from "./Ask";
import { Icon } from "./Icon";
import { Button, Card, ErrorNote, SectionHeader } from "./ui";

/** Two rows of the grid; the rest is behind a button, so the results stay close. */
const FIRST = 6;

/**
 * The night's photos, with the results. People from that night (and whoever
 * runs it) see them and add their own; for anyone else there is nothing here.
 */
export function NightPhotos({ sessionId, className }: { sessionId: string; className?: string }) {
  const { data, reload } = usePoll(() => Api.nightPhotos(sessionId), 20000, [sessionId]);
  const [showAll, setShowAll] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const upload = useUpload(sessionId, reload);
  const input = useRef<HTMLInputElement>(null);

  if (!data || (data.photos.length === 0 && !data.canAdd)) return null;
  const { photos, canAdd } = data;
  const shown = showAll ? photos : photos.slice(0, FIRST);
  const add = (primary: boolean) =>
    canAdd && (
      <Button size={primary ? "md" : "sm"} variant={primary ? "primary" : "secondary"} className={primary ? "w-full" : undefined} busy={!!upload.progress} onClick={() => input.current?.click()}>
        {upload.progress ? `Adding ${upload.progress.at} of ${upload.progress.of}` : <><Icon name="camera" /> Add photos</>}
      </Button>
    );

  return (
    <Card className={className}>
      <SectionHeader title={photos.length > 0 ? `Photos (${photos.length})` : "Photos"} action={photos.length > 0 && add(false)} />
      {photos.length === 0 ? (
        <>
          <p className="mb-4 text-sm text-help">Got any from the night? Add them here for everyone who was there.</p>
          {add(true)}
        </>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5" aria-label="Photos from the night">
          {shown.map((p, i) => (
            <li key={p.id}>
              <button
                type="button"
                className="block aspect-square w-full overflow-hidden rounded-xl bg-line"
                aria-label={`Open photo ${i + 1} of ${photos.length}${p.by ? `, added by ${p.by}` : ""}`}
                onClick={() => setOpenId(p.id)}
              >
                <img src={nightPhotoUrl(sessionId, p.id, "thumb")} alt="" loading="lazy" className="size-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {photos.length > FIRST && !showAll && (
        <Button variant="ghost" className="mt-3 w-full" onClick={() => setShowAll(true)}>
          Show all {photos.length} photos
        </Button>
      )}
      <p className="mt-3 text-xs text-help">Only people from this night can see them.</p>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        aria-label="Photos to add"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = ""; // so picking the same photo again still counts as a change
          void upload.add(files);
        }}
      />
      {(upload.problem || upload.failed.length > 0) && (
        <div className="mt-3 space-y-2" role="alert">
          <ErrorNote message={upload.problem} />
          {upload.failed.length > 0 && !upload.progress && (
            <Button variant="secondary" size="sm" onClick={() => void upload.add(upload.failed)}>
              Try {upload.failed.length === 1 ? "it" : `those ${upload.failed.length}`} again
            </Button>
          )}
        </div>
      )}
      {openId && <Viewer sessionId={sessionId} photos={photos} startId={openId} onClose={() => setOpenId(null)} onDeleted={reload} />}
    </Card>
  );
}

/** Shrinks and sends the picked photos one by one: a phone can't hold many full-size pictures in memory at once. */
function useUpload(sessionId: string, onAdded: () => void) {
  const [progress, setProgress] = useState<{ at: number; of: number } | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  /** The ones that didn't make it but may on another try. */
  const [failed, setFailed] = useState<File[]>([]);

  const add = async (files: File[]) => {
    if (files.length === 0) return;
    setProblem(null);
    setFailed([]);
    const again: File[] = [];
    let unreadable = 0;
    let why = "";
    for (const [i, file] of files.entries()) {
      setProgress({ at: i + 1, of: files.length });
      let jpegs: { photo: Blob; thumb: Blob };
      try {
        jpegs = await shrink(file);
      } catch {
        unreadable++;
        continue;
      }
      try {
        await Api.addNightPhoto(sessionId, jpegs.photo, jpegs.thumb);
        onAdded();
      } catch (e) {
        again.push(file);
        why = (e as Error).message;
      }
    }
    setProgress(null);
    setFailed(again);
    const lines = [
      again.length > 0 && `${plural(again.length, "photo")} didn't upload. ${why}.`.replace(/\.\.$/, "."),
      unreadable > 0 && (files.length === 1 ? CANT_READ : `${plural(unreadable, "photo")} couldn't be opened. Try a different one, or a screenshot of it.`),
    ];
    setProblem(lines.filter(Boolean).join(" ") || null);
  };
  return { add, progress, problem, failed };
}

async function shrink(file: File): Promise<{ photo: Blob; thumb: Blob }> {
  const img = await openImage(file);
  try {
    const { naturalWidth: width, naturalHeight: height } = img;
    const all = { x: 0, y: 0, width, height };
    return {
      photo: await toJpeg(img, all, fitWithin(width, height, NIGHT_PHOTO_SIZE)),
      thumb: await toJpeg(img, all, fitWithin(width, height, NIGHT_THUMB_SIZE), 0.8),
    };
  } finally {
    URL.revokeObjectURL(img.src);
  }
}

/** One photo at a time over the whole screen: swipe, arrow keys or the arrows to move, and save or delete. */
function Viewer({
  sessionId,
  photos,
  startId,
  onClose,
  onDeleted,
}: {
  sessionId: string;
  photos: NightPhoto[];
  startId: string;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Followed by id, so photos someone else adds meanwhile don't move this one.
  const [currentId, setCurrentId] = useState(startId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const found = photos.findIndex((p) => p.id === currentId);
  const index = Math.max(0, found);
  const photo = photos[index];
  const ids = photos.map((p) => p.id).join();

  // Keep the current photo in view when the list around it changes, and at the start.
  useEffect(() => {
    const el = strip.current;
    if (el) el.scrollTo({ left: index * el.clientWidth, behavior: "instant" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids]);

  const go = (by: number) => {
    const el = strip.current;
    const next = index + by;
    if (el && next >= 0 && next < photos.length) el.scrollTo({ left: next * el.clientWidth, behavior: "instant" });
  };
  const keys = useRef({ go, onClose });
  keys.current = { go, onClose };
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('[role="alertdialog"]')) return; // the delete question has the keyboard
      if (e.key === "Escape") keys.current.onClose();
      if (e.key === "ArrowLeft") keys.current.go(-1);
      if (e.key === "ArrowRight") keys.current.go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      back?.focus?.();
    };
  }, []);

  if (!photo) return null;

  const remove = async () => {
    if (!(await ask({ title: "Delete this photo?", body: "It goes for everyone from the night. This can't be undone.", yes: "Delete photo", no: "Keep it", danger: true }))) return;
    setBusy(true);
    setError(null);
    try {
      await Api.deleteNightPhoto(sessionId, photo.id);
      const neighbor = photos[index + 1] ?? photos[index - 1];
      if (neighbor) setCurrentId(neighbor.id);
      else onClose();
      onDeleted();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    setError(null);
    try {
      await savePhoto(nightPhotoUrl(sessionId, photo.id, "full"), `bh-padel-${photo.id.slice(0, 8)}.jpg`);
    } catch {
      setError("That photo couldn't be saved. Try again.");
    }
  };

  const round = "flex size-11 shrink-0 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 disabled:opacity-30";
  return (
    <div role="dialog" aria-modal="true" aria-label="Photos from the night" className="fixed inset-0 z-50 flex flex-col bg-navy text-white">
      <div className="flex items-center gap-3 px-3 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <button ref={closeButton} type="button" aria-label="Close photos" className={round} onClick={onClose}>
          <Icon name="x" />
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold" aria-live="polite">
          <span className="tabular">{index + 1} of {photos.length}</span>
          {photo.by && <span className="text-white/75"> · Added by {firstName(photo.by)}</span>}
        </p>
        <button type="button" aria-label="Save photo" className={round} disabled={busy} onClick={() => void save()}>
          <Icon name="download" />
        </button>
        {photo.canDelete && (
          <button type="button" aria-label="Delete photo" className={round} disabled={busy} onClick={() => void remove()}>
            <Icon name="trash" />
          </button>
        )}
      </div>
      {error && <p role="alert" className="px-4 pb-2 text-center text-sm font-semibold text-white">{error}</p>}
      <div
        ref={strip}
        className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onScroll={(e) => {
          const at = photos[Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth)];
          if (at) setCurrentId(at.id);
        }}
      >
        {photos.map((p, i) => (
          <div key={p.id} className="flex h-full w-full shrink-0 snap-center snap-always items-center justify-center">
            {/* Only this photo and its neighbors, so opening one doesn't download the whole night. */}
            {Math.abs(i - index) <= 1 && (
              <img
                src={nightPhotoUrl(sessionId, p.id, "full")}
                alt={p.by ? `Added by ${p.by}` : "From the night"}
                className="size-full bg-contain bg-center bg-no-repeat object-contain"
                style={{ backgroundImage: `url("${nightPhotoUrl(sessionId, p.id, "thumb")}")` }}
              />
            )}
          </div>
        ))}
      </div>
      <div className="hidden justify-center gap-3 p-3 sm:flex">
        <button type="button" aria-label="Previous photo" className={round} disabled={index === 0} onClick={() => go(-1)}>
          <Icon name="back" />
        </button>
        <button type="button" aria-label="Next photo" className={round} disabled={index === photos.length - 1} onClick={() => go(1)}>
          <Icon name="back" className="rotate-180" />
        </button>
      </div>
    </div>
  );
}

/** On a phone, the share sheet: its "Save Image" puts the photo with the others, where a download ends up in Files. */
async function savePhoto(url: string, name: string): Promise<void> {
  if (window.matchMedia("(pointer: coarse)").matches && "canShare" in navigator) {
    const res = await fetch(url);
    if (!res.ok) throw new Error("not saved");
    const file = new File([await res.blob()], name, { type: "image/jpeg" });
    if (navigator.canShare({ files: [file] })) {
      try {
        return await navigator.share({ files: [file] });
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // closed the sheet
      }
    }
  }
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
}
