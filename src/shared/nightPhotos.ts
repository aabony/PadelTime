// Photos of a night, added once it's over and shown with its results. The phone
// shrinks each one before uploading (which also drops its location and camera
// details) and sends two JPEGs: one to look at, and a small one for the grid.

/** Longest side of the photo people open and save. */
export const NIGHT_PHOTO_SIZE = 2048;
/** Longest side of the one in the grid. */
export const NIGHT_THUMB_SIZE = 480;
/** The server's limits. A 2048px JPEG is normally well under 1.5 MB. */
export const NIGHT_PHOTO_MAX_BYTES = 6_000_000;
export const NIGHT_THUMB_MAX_BYTES = 400_000;
/** Most photos one night holds. */
export const MAX_NIGHT_PHOTOS = 500;

export interface NightPhoto {
  id: string;
  /** Who added it; null once their account is gone. */
  by: string | null;
  /** The viewer may delete it: their own, or any of them for the organizer. */
  canDelete: boolean;
}

export interface NightPhotos {
  /** Newest first. */
  photos: NightPhoto[];
  /** The night is over and has room for more. */
  canAdd: boolean;
}

export function nightPhotoUrl(sessionId: string, photoId: string, size: "full" | "thumb"): string {
  return `/api/sessions/${sessionId}/photos/${photoId}${size === "thumb" ? "?size=thumb" : ""}`;
}

/** Where a photo is kept in the bucket. */
export function nightPhotoKey(sessionId: string, photoId: string, size: "full" | "thumb"): string {
  return `nights/${sessionId}/${photoId}/${size}.jpg`;
}

/** The size a picture is shrunk to so its longest side fits `max`. Small ones stay as they are. */
export function fitWithin(width: number, height: number, max: number): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}
