import { useEffect, useRef, useState } from "react";
import { authClient } from "../lib/auth";
import { Api } from "../lib/api";
import { MAX_ZOOM, PHOTO_SIZE, clampCrop, cropSide, startCrop } from "../../shared/photo";
import type { Crop } from "../../shared/photo";
import { Avatar, Button, ErrorNote, Modal, cls } from "./ui";

const CANT_READ = "That photo couldn't be opened. Try a different one, or a screenshot of it.";

/**
 * My profile photo: shows it, and lets me add, change or remove it. It saves
 * by itself, separately from the form under it.
 */
export function PhotoPicker({
  name,
  photo,
  onChange,
  big = false,
}: {
  name: string;
  photo: string | null;
  onChange: (photo: string | null) => void;
  /** Centered and larger, for a step of its own. */
  big?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<HTMLImageElement | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.src = url;
    try {
      await img.decode();
      setPicked(img);
    } catch {
      URL.revokeObjectURL(url);
      setError(CANT_READ);
    }
  };
  const close = () => {
    if (picked) URL.revokeObjectURL(picked.src);
    setPicked(null);
  };
  const saved = (next: string | null) => {
    onChange(next);
    // The sign-in cookie holds a copy for a few minutes: refresh it so the header follows. The photo is saved either way.
    void authClient.updateUser({ image: next }).catch(() => {});
  };
  const remove = async () => {
    setRemoving(true);
    setError(null);
    try {
      await Api.removePhoto();
      saved(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRemoving(false);
    }
  };

  return (
    <div className={big ? undefined : "mb-6"}>
      <div className={big ? "flex flex-col items-center gap-4 text-center" : "flex items-center gap-4"}>
        <button type="button" className="rounded-full" aria-label={photo ? "Change photo" : "Add a photo"} onClick={() => input.current?.click()}>
          <Avatar name={name} photo={photo} size="xl" className={big ? "size-32! text-4xl!" : undefined} />
        </button>
        <div className="min-w-0">
          <div className={cls("flex flex-wrap items-center gap-1", big && "justify-center")}>
            <Button type="button" variant={big && !photo ? "primary" : "secondary"} size={big && !photo ? "lg" : "sm"} onClick={() => input.current?.click()}>
              {photo ? "Change photo" : "Add a photo"}
            </Button>
            {photo && (
              <Button type="button" variant="subtle" size="sm" busy={removing} onClick={() => void remove()}>
                Remove
              </Button>
            )}
          </div>
          <p className="mt-1.5 text-sm text-help">
            {photo ? "Other players see it on game night." : "Optional. Helps other players find you on game night."} Private to your game night, never public.
          </p>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Profile photo"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // so picking the same photo again still counts as a change
          void pick(file);
        }}
      />
      {error && (
        <div className="mt-3">
          <ErrorNote message={error} />
        </div>
      )}
      <Modal open={!!picked} onClose={close} title="Position your photo" sheet>
        {picked && (
          <Cropper
            img={picked}
            onSaved={(next) => {
              saved(next);
              close();
            }}
          />
        )}
      </Modal>
    </div>
  );
}

/** Drag to move, slide to zoom; the circle is what everyone will see. */
function Cropper({ img, onSaved }: { img: HTMLImageElement; onSaved: (photo: string) => void }) {
  const { naturalWidth: w, naturalHeight: h } = img;
  const frame = useRef<HTMLDivElement>(null);
  const [frameSize, setFrameSize] = useState(0);
  const [crop, setCrop] = useState<Crop>(() => startCrop(w, h));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const el = frame.current;
    if (!el) return;
    const measure = () => setFrameSize(el.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  /** Screen pixels per picture pixel. */
  const scale = frameSize / cropSide(w, h, crop.zoom);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved((await Api.uploadPhoto(await cropToJpeg(img, crop))).photo);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div
        ref={frame}
        data-testid="crop"
        className="relative mx-auto aspect-square w-full max-w-72 cursor-grab touch-none select-none overflow-hidden rounded-2xl bg-navy active:cursor-grabbing"
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId) || !e.isPrimary) return;
          const { movementX: dx, movementY: dy } = e;
          setCrop((c) => clampCrop({ ...c, x: c.x - dx / scale, y: c.y - dy / scale }, w, h));
        }}
      >
        {frameSize > 0 && (
          <img
            src={img.src}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{ width: w * scale, height: h * scale, left: frameSize / 2 - crop.x * scale, top: frameSize / 2 - crop.y * scale }}
          />
        )}
        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[0_0_0_999px_rgba(15,29,53,0.55)] ring-2 ring-white" />
      </div>
      <label className="flex items-center gap-3 text-sm font-semibold text-muted">
        Zoom
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={crop.zoom}
          onChange={(e) => {
            const zoom = Number(e.target.value);
            setCrop((c) => clampCrop({ ...c, zoom }, w, h));
          }}
          className="h-8 min-w-0 flex-1 accent-royal"
        />
      </label>
      <p className="text-center text-sm text-help">Drag the photo so your face fills the circle.</p>
      <ErrorNote message={error} />
      <Button type="button" className="w-full" size="lg" busy={busy} onClick={() => void save()}>
        Save photo
      </Button>
    </div>
  );
}

/** The cropped square as a small JPEG. Redrawing it also drops the original's location and camera details. */
async function cropToJpeg(img: HTMLImageElement, crop: Crop): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = PHOTO_SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(CANT_READ);
  const side = cropSide(img.naturalWidth, img.naturalHeight, crop.zoom);
  ctx.fillStyle = "#fff"; // a see-through PNG would otherwise turn black
  ctx.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, crop.x - side / 2, crop.y - side / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.85));
  if (!blob) throw new Error(CANT_READ);
  return blob;
}
