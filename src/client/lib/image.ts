export const CANT_READ = "That photo couldn't be opened. Try a different one, or a screenshot of it.";

/** Opens a picked file as a picture. The caller frees it with URL.revokeObjectURL(img.src). */
export async function openImage(file: Blob): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = URL.createObjectURL(file);
  try {
    await img.decode();
    return img;
  } catch {
    URL.revokeObjectURL(img.src);
    throw new Error(CANT_READ);
  }
}

/** Part of a picture, redrawn as a JPEG of the given size. Redrawing also drops the original's location and camera details. */
export async function toJpeg(
  img: HTMLImageElement,
  from: { x: number; y: number; width: number; height: number },
  size: { width: number; height: number },
  quality = 0.85,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(CANT_READ);
  ctx.fillStyle = "#fff"; // a see-through PNG would otherwise turn black
  ctx.fillRect(0, 0, size.width, size.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, from.x, from.y, from.width, from.height, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
  // Phones allow web pages little canvas memory: give it back now, not whenever the canvas is cleaned up.
  canvas.width = canvas.height = 0;
  if (!blob) throw new Error(CANT_READ);
  return blob;
}
