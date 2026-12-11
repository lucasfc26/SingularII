/**
 * After a new version is deployed, a tab still running the old one asks for page
 * files (chunks) whose names changed. Instead of breaking, reload once so the
 * browser picks up the new version. The guard avoids reload loops.
 */
const KEY = 'singularii:chunk-reload';
const CHUNK_ERROR = /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i;

export const isChunkError = (e: unknown) => CHUNK_ERROR.test(String((e as { message?: string })?.message ?? e ?? ''));

/** Reloads the page unless it was just reloaded for the same reason (returns whether it did). */
export function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 15_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    /* storage blocked: reload anyway, once per page */
    if ((window as { __chunkReloaded?: boolean }).__chunkReloaded) return false;
    (window as { __chunkReloaded?: boolean }).__chunkReloaded = true;
  }
  window.location.reload();
  return true;
}

/** Like React.lazy's loader, but recovers from a missing chunk by reloading. */
export function retryImport<T>(load: () => Promise<T>): () => Promise<T> {
  return () =>
    load().catch((e) => {
      if (isChunkError(e) && reloadOnce()) return new Promise<T>(() => undefined); // the page is reloading
      throw e;
    });
}
