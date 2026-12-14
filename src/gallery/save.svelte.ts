import { getRoot, pickRoot, requestRootPermission, rootPermission } from "../save/rootStore";
import { saveToDownloads, saveToFolder, type SaveProgress } from "../save/saver";
import type { MediaItem } from "../shared/types";

const ALL_SITES = { origins: ["<all_urls>"] };

/** The step the save bar shows. Each browser prompt needs its own click, so they are separate buttons. */
export type SaveStep = "pickRoot" | "allowSites" | "allowFolder" | "ready";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class SaveFlow {
  root = $state<FileSystemDirectoryHandle | null>(null);
  sitesAllowed = $state(false);
  sitesRefused = $state(false);
  folderGranted = $state(false);
  downloadsMode = $state(false);
  progress = $state<SaveProgress | null>(null);
  running = $state(false);
  error = $state<string | null>(null);
  /** Where the last save went, for Retry failed. */
  private lastDir: FileSystemDirectoryHandle | null = null;
  private lastItems: MediaItem[] = [];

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
    this.lastItems = items;
    const onProgress = (p: SaveProgress) => (this.progress = { ...p, failed: [...p.failed] });
    try {
      if (this.downloadsMode) {
        this.lastDir = null;
        await saveToDownloads(items, folderName, chrome.downloads.download, onProgress);
      } else if (this.root) {
        const result = await saveToFolder(items, this.root, folderName, fetch, onProgress);
        this.lastDir = await this.root.getDirectoryHandle(result.folderName);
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
    const failed = new Set(this.progress?.failed.map((f) => f.key));
    const items = this.lastItems.filter((i) => failed.has(i.key));
    if (!items.length || this.running) return;
    this.running = true;
    this.error = null;
    const folderName = this.progress!.folderName;
    const onProgress = (p: SaveProgress) => (this.progress = { ...p, failed: [...p.failed] });
    try {
      if (this.downloadsMode || !this.lastDir || !this.root) {
        await saveToDownloads(items, folderName, chrome.downloads.download, onProgress);
      } else {
        await saveToFolder(items, this.root, folderName, fetch, onProgress, { dir: this.lastDir });
      }
      this.lastItems = items;
    } catch (e) {
      this.error = message(e);
    } finally {
      this.running = false;
    }
  }
}
