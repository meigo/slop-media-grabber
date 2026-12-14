import { fileNameFor, sanitizeFolderName, uniqueName } from "../core/filenames";
import type { MediaItem } from "../shared/types";
import { createUniqueDir, existingNames, writeFile } from "./fsTarget";

export interface SaveProgress {
  /** Items processed, saved or failed. */
  done: number;
  total: number;
  failed: { key: string; error: string }[];
  /** The folder actually written to (may have a " (2)" suffix). */
  folderName: string;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Runs `job` over `items` with at most `limit` running at once. */
async function pool<T>(items: T[], limit: number, job: (item: T, index: number) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      await job(items[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** item.url is only a guess until it has been measured (e.g. ArtStation 4k): try each candidate until one works. */
async function fetchFirst(fetchFn: typeof fetch, urls: string[]): Promise<{ res: Response; url: string }> {
  let error: unknown = null;
  for (const url of [...new Set(urls)]) {
    try {
      const res = await fetchFn(url, { credentials: "omit" });
      if (res.ok) return { res, url };
      error ??= new Error(`HTTP ${res.status}`);
    } catch (e) {
      error ??= e;
    }
  }
  throw error;
}

export async function saveToFolder(
  items: MediaItem[],
  root: FileSystemDirectoryHandle,
  folderName: string,
  fetchFn: typeof fetch,
  onProgress: (p: SaveProgress) => void,
  opts: { concurrency?: number; dir?: FileSystemDirectoryHandle } = {},
): Promise<SaveProgress> {
  const dir = opts.dir ?? (await createUniqueDir(root, sanitizeFolderName(folderName, "Media")));
  const taken = await existingNames(dir);
  const progress: SaveProgress = { done: 0, total: items.length, failed: [], folderName: dir.name };
  onProgress(progress);

  await pool(items, opts.concurrency ?? 4, async (item, i) => {
    try {
      const { res, url } = await fetchFirst(fetchFn, [item.url, ...item.candidates]);
      const blob = await res.blob();
      const name = uniqueName(fileNameFor({ ...item, url }, i + 1, res.headers.get("content-type") ?? blob.type), taken);
      await writeFile(dir, name, blob);
    } catch (e) {
      progress.failed.push({ key: item.key, error: message(e) });
    }
    progress.done++;
    onProgress(progress);
  });
  return progress;
}

export async function saveToDownloads(
  items: MediaItem[],
  folderName: string,
  download: typeof chrome.downloads.download,
  onProgress: (p: SaveProgress) => void,
  /** Resolves when the download ends: null if it completed, else Chrome's interrupt reason. */
  waitForEnd: (id: number) => Promise<string | null> = async () => null,
): Promise<SaveProgress> {
  const taken = new Set<string>();
  folderName = sanitizeFolderName(folderName, "Media");
  const progress: SaveProgress = { done: 0, total: items.length, failed: [], folderName };
  onProgress(progress);
  for (const [i, item] of items.entries()) {
    try {
      const name = uniqueName(fileNameFor(item, i + 1), taken);
      // Like saveToFolder: item.url may be a guess (ArtStation 4k), so fall back to the other candidates.
      let error: string | null = "no URL";
      for (const url of [...new Set([item.url, ...item.candidates])]) {
        try {
          const id = await download({ url, filename: `Slop Refs/${folderName}/${name}`, conflictAction: "uniquify", saveAs: false });
          error = await waitForEnd(id);
        } catch (e) {
          error = message(e);
        }
        if (!error) break;
      }
      if (error) throw new Error(error);
    } catch (e) {
      progress.failed.push({ key: item.key, error: message(e) });
    }
    progress.done++;
    onProgress(progress);
  }
  return progress;
}
