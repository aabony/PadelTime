/**
 * Hand a link to the phone's share sheet, or copy it on a computer. The link goes inside the
 * text: WhatsApp and the macOS sheet drop one of the two when both are given.
 * True when it was copied, so the button can say so.
 */
export async function shareLink({ title, text, url }: { title: string; text: string; url: string }): Promise<boolean> {
  const phone = window.matchMedia?.("(pointer: coarse)").matches;
  if (phone && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text: `${text} ${url}` });
      return false;
    } catch (e) {
      if ((e as Error).name === "AbortError") return false; // closed the sheet
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    window.prompt("Copy this:", url);
    return false;
  }
}
