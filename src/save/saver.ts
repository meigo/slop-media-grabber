import { fileNameFor, uniqueName } from "../core/filenames";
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

export async function saveToFolder(
  items: MediaItem[],
  root: FileSystemDirectoryHandle,
  folderName: string,
  fetchFn: typeof fetch,
  onProgress: (p: SaveProgress) => void,
  opts: { concurrency?: number; dir?: FileSystemDirectoryHandle } = {},
): Promise<SaveProgress> {
  const dir = opts.dir ?? (await createUniqueDir(root, folderName));
  const taken = await existingNames(dir);
  const progress: SaveProgress = { done: 0, total: items.length, failed: [], folderName: dir.name };
  onProgress(progress);

  await pool(items, opts.concurrency ?? 4, async (item, i) => {
    try {
      const res = await fetchFn(item.url, { credentials: "omit" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const name = uniqueName(fileNameFor(item, i + 1, res.headers.get("content-type") ?? blob.type), taken);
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
): Promise<SaveProgress> {
  const taken = new Set<string>();
  const progress: SaveProgress = { done: 0, total: items.length, failed: [], folderName };
  onProgress(progress);
  for (const [i, item] of items.entries()) {
    try {
      const name = uniqueName(fileNameFor(item, i + 1), taken);
      await download({ url: item.url, filename: `Slop Refs/${folderName}/${name}`, conflictAction: "uniquify" });
    } catch (e) {
      progress.failed.push({ key: item.key, error: message(e) });
    }
    progress.done++;
    onProgress(progress);
  }
  return progress;
}
