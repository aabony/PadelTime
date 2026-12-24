// Profile photos. The phone crops the picked picture to a square and shrinks
// it before uploading, so what we store is one small JPEG without the
// original's location or other metadata.

/** Width and height of the stored photo: sharp at the largest size shown, on a high-density screen. */
export const PHOTO_SIZE = 480;
/** The server's limit. A 480px JPEG is well under 100 KB. */
export const PHOTO_MAX_BYTES = 300_000;
/** How far the crop screen zooms in. */
export const MAX_ZOOM = 4;

const PREFIX = "/api/photos/";

export function photoPath(photoId: string): string {
  return `${PREFIX}${photoId}`;
}

/** The account's photo address, or null. Only ever one of ours: the sign-in library lets an account set `image` to any text. */
export function ownPhoto(image: string | null | undefined): string | null {
  return image && /^\/api\/photos\/[0-9a-f-]{36}$/.test(image) ? image : null;
}

/** Is this really a JPEG (by its first bytes, whatever the upload claims)? */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** What part of a picture is in the crop window: its center in picture pixels, and the zoom (1 = the largest square that fits). */
export interface Crop {
  x: number;
  y: number;
  zoom: number;
}

export function startCrop(width: number, height: number): Crop {
  return { x: width / 2, y: height / 2, zoom: 1 };
}

/** The side of the cropped square, in picture pixels. */
export function cropSide(width: number, height: number, zoom: number): number {
  return Math.min(width, height) / zoom;
}

/** Keep the window inside the picture, so a photo never has empty edges. */
export function clampCrop(crop: Crop, width: number, height: number): Crop {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom));
  const half = cropSide(width, height, zoom) / 2;
  const within = (v: number, size: number) => Math.min(size - half, Math.max(half, v));
  return { x: within(crop.x, width), y: within(crop.y, height), zoom };
}
