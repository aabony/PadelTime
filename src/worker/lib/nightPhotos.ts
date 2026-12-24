import type { Env } from "../env";

/** Deletes every picture of a night from the bucket. Its rows go with the night itself. */
export async function deleteNightPhotos(bucket: Env["PHOTOS"], sessionId: string): Promise<void> {
  if (!bucket) return;
  let cursor: string | undefined;
  do {
    const page = await bucket.list({ prefix: `nights/${sessionId}/`, cursor });
    if (page.objects.length > 0) await bucket.delete(page.objects.map((o) => o.key));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
}
