import { getRoot, pickRoot, requestRootPermission, rootPermission } from "../save/rootStore";
import { saveToDownloads, saveToFolder, type SaveProgress } from "../save/saver";
import type { MediaItem } from "../shared/types";

const ALL_SITES = { origins: ["<all_urls>"] };

/** The step the save bar shows. Each browser prompt needs its own click, so they are separate buttons. */
export type SaveStep = "pickRoot" | "allowSites" | "allowFolder" | "ready";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

const download = (o: chrome.downloads.DownloadOptions) => chrome.downloads.download(o);

/** Resolves when download `id` completes (null) or is interrupted (its reason). */
function waitForDownload(id: number): Promise<string | null> {
  return new Promise((resolve) => {
    const finish = (r: string | null) => {
      chrome.downloads.onChanged.removeListener(onChanged);
      resolve(r);
    };
    const onChanged = (d: chrome.downloads.DownloadDelta) => {
      if (d.id !== id) return;
      if (d.state?.current === "complete") finish(null);
      else if (d.state?.current === "interrupted") finish(d.error?.current ?? "interrupted");
    };
    chrome.downloads.onChanged.addListener(onChanged);
    // It may already have ended before the listener was added.
    void chrome.downloads.search({ id }).then(([d]) => {
      if (d?.state === "complete") finish(null);
      else if (d?.state === "interrupted") finish(d.error ?? "interrupted");
    });
  });
}

export class SaveFlow {
  root = $state<FileSystemDirectoryHandle | null>(null);
  sitesAllowed = $state(false);
  sitesRefused = $state(false);
  folderGranted = $state(false);
  downloadsMode = $state(false);
  progress = $state<SaveProgress | null>(null);
  running = $state(false);
  error = $state<string | null>(null);
  /** The last save, kept together so Retry failed and its summary refer to it, not to today's checkbox. */
  last = $state<{ mode: "folder" | "downloads"; where: string; dir: FileSystemDirectoryHandle | null; items: MediaItem[] } | null>(
    null,
  );

  step: SaveStep = $derived(
    this.downloadsMode
      ? "ready"
      : !this.root
        ? "pickRoot"
        : !this.sitesAllowed
          ? "allowSites"
          : !this.folderGranted
            ? "allowFolder"
            : "ready",
  );

  async init(): Promise<void> {
    const [root, allowed, stored] = await Promise.all([
      getRoot(),
      chrome.permissions.contains(ALL_SITES),
      chrome.storage.local.get("downloadsMode"),
    ]);
    this.root = root;
    this.sitesAllowed = allowed;
    this.downloadsMode = stored.downloadsMode === true;
    this.folderGranted = root ? (await rootPermission(root)) === "granted" : false;
  }

  async chooseRoot(): Promise<void> {
    try {
      this.root = await pickRoot();
      this.folderGranted = true;
    } catch (e) {
      if ((e as DOMException).name !== "AbortError") this.error = message(e);
    }
  }

  async allowSites(): Promise<void> {
    this.sitesAllowed = await chrome.permissions.request(ALL_SITES);
    this.sitesRefused = !this.sitesAllowed;
  }

  async allowFolder(): Promise<void> {
    if (this.root) this.folderGranted = await requestRootPermission(this.root);
  }

  async setDownloadsMode(on: boolean): Promise<void> {
    this.downloadsMode = on;
    await chrome.storage.local.set({ downloadsMode: on });
  }

  async save(items: MediaItem[], folderName: string): Promise<void> {
    if (this.running || !items.length) return;
    this.running = true;
    this.error = null;
    this.progress = null;
    this.last = null;
    const onProgress = (p: SaveProgress) => (this.progress = { ...p, failed: [...p.failed] });
    try {
      if (this.downloadsMode) {
        this.last = { mode: "downloads", where: "Downloads/Slop Refs", dir: null, items };
        await saveToDownloads(items, folderName, download, onProgress, waitForDownload);
      } else if (this.root) {
        const root = this.root;
        this.last = { mode: "folder", where: root.name, dir: null, items };
        const result = await saveToFolder(items, root, folderName, (u, o) => fetch(u, o), onProgress);
        this.last = { ...this.last, dir: await root.getDirectoryHandle(result.folderName) };
      }
    } catch (e) {
      // Usually the folder was moved or permission was revoked: ask again next time.
      this.error = message(e);
      if (this.root) this.folderGranted = (await rootPermission(this.root).catch(() => "denied")) === "granted";
    } finally {
      this.running = false;
    }
  }

  async retryFailed(): Promise<void> {
    const last = this.last;
    const failed = new Set(this.progress?.failed.map((f) => f.key));
    const items = last?.items.filter((i) => failed.has(i.key)) ?? [];
    if (!last || !items.length || this.running) return;
    if (last.mode === "folder" && (!last.dir || !this.root)) return;
    this.running = true;
    this.error = null;
    const folderName = this.progress!.folderName;
    const onProgress = (p: SaveProgress) => (this.progress = { ...p, failed: [...p.failed] });
    try {
      // Same destination as the save being retried, whatever the Downloads mode checkbox says now.
      if (last.mode === "downloads") {
        await saveToDownloads(items, folderName, download, onProgress, waitForDownload);
      } else {
        await saveToFolder(items, this.root!, folderName, (u, o) => fetch(u, o), onProgress, { dir: last.dir! });
      }
      this.last = { ...last, items };
    } catch (e) {
      this.error = message(e);
    } finally {
      this.running = false;
    }
  }
}
