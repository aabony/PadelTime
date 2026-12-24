/** Where the app lived when it was called PadelTime. */
export const OLD_HOST = "padeltime.andrewabony.com";

/**
 * The same page on the app's current address, for a request to the old one.
 * Null when it shouldn't move: any other host, no new address configured, or
 * /api, which Meta's WhatsApp webhook and tabs still open on the old address use.
 */
export function newAddressFor(requestUrl: string, appUrl: string | undefined): string | null {
  const url = new URL(requestUrl);
  if (url.hostname !== OLD_HOST || !appUrl) return null;
  if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return null;
  const base = new URL(appUrl);
  if (base.hostname === OLD_HOST) return null;
  return base.origin + url.pathname + url.search;
}
