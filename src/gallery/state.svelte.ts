import { SvelteSet } from "svelte/reactivity";
import { DEFAULT_FILTERS, initialSelection, visibleItems, type Filters } from "../core/filters";
import { sanitizeFolderName } from "../core/filenames";
import { applyMeasured, buildItems, expandItem, mergeItems } from "../core/items";
import { LookupQueue } from "../core/lookupQueue";
import { pageFetch, scanTab, scrollTab, SOURCE_TAB_GONE, SOURCE_TAB_MOVED, tabUrl } from "../chrome/tab";
import { samePage } from "../core/page";
import { ruleById } from "../rules/index";
import type { MediaItem } from "../shared/types";
import { measure } from "./measure";

const MEASURE_CONCURRENCY = 6;
const LOAD_MORE_MAX_STEPS = 20;
export const TILE_SIZE = { min: 120, max: 400, default: 160 };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class Gallery {
  readonly tabId: number;
  items = $state<MediaItem[]>([]);
  selected = new SvelteSet<string>();
  filters = $state<Filters>({ ...DEFAULT_FILTERS, kinds: new Set(DEFAULT_FILTERS.kinds) });
  page = $state({ title: "", host: "", url: "" });
  folderName = $state("");
  error = $state<string | null>(null);
  scanning = $state(true);
  loadingMore = $state(false);
  /** Open preview: the item's key, and where it was in the visible list (for when it goes away). */
  lightbox = $state<{ key: string; index: number } | null>(null);
  /** Minimum tile width in px (the grid fills the row); remembered in chrome.storage.local. */
  tileSize = $state(TILE_SIZE.default);

  visible = $derived(visibleItems(this.items, this.filters));
  /** What Save writes: ticked and currently shown. */
  toSave = $derived(this.visible.filter((i) => this.selected.has(i.key)));

  private stopRequested = false;
  private lastClicked: string | null = null;
  private measured = new Set<string>();
  private measureQueue: string[] = [];
  private measuring = 0;
  private queues = new Map<string, LookupQueue>();

  constructor(tabId: number) {
    this.tabId = tabId;
  }

  async init(): Promise<void> {
    void chrome.storage.local.get("tileSize").then(({ tileSize }) => {
      if (typeof tileSize === "number") this.tileSize = Math.min(TILE_SIZE.max, Math.max(TILE_SIZE.min, tileSize));
    });
    try {
      const scan = await scanTab(this.tabId);
      this.page = { title: scan.title, host: scan.host, url: scan.pageUrl };
      this.folderName = sanitizeFolderName(scan.title, scan.host);
      this.items = buildItems(scan, 0);
      for (const key of initialSelection(this.items, this.filters)) this.selected.add(key);
      this.queueMeasure(this.items);
    } catch (e) {
      this.error = message(e);
    } finally {
      this.scanning = false;
    }
  }

  /** Adds new items (from Load more or a lookup); ticks new full-size ones that pass the filters. */
  addItems(incoming: MediaItem[]): void {
    const before = new Set(this.items.flatMap((i) => i.aliases));
    this.items = mergeItems(this.items, incoming);
    const fresh = this.items.filter((i) => !i.aliases.some((k) => before.has(k)));
    for (const key of initialSelection(fresh, this.filters)) this.selected.add(key);
    // Merges can swap in a bigger URL on an existing tile; queueMeasure skips URLs already measured.
    this.queueMeasure(this.items);
  }

  update(key: string, patch: Partial<MediaItem>): void {
    this.items = this.items.map((i) => (i.key === key ? { ...i, ...patch } : i));
  }

  queueMeasure(items: MediaItem[]): void {
    for (const item of items) {
      if (this.measured.has(item.url)) continue;
      this.measured.add(item.url);
      this.measureQueue.push(item.key);
    }
    while (this.measuring < MEASURE_CONCURRENCY && this.measureQueue.length) void this.measureNext();
  }

  private async measureNext(): Promise<void> {
    const key = this.measureQueue.shift();
    if (!key) return;
    this.measuring++;
    try {
      const item = this.items.find((i) => i.key === key);
      if (item) {
        const r = await measure(item);
        if (r) {
          // The URL that loaded counts as measured too, so Load more doesn't fetch it again.
          this.measured.add(r.url);
          // Dropped if a lookup or merge gave the item another URL while this ran.
          this.items = applyMeasured(this.items, key, item.url, r);
        }
      }
    } finally {
      this.measuring--;
      if (this.measureQueue.length) void this.measureNext();
    }
  }

  toggle(key: string, shift: boolean): void {
    const select = !this.selected.has(key);
    let keys = [key];
    if (shift && this.lastClicked) {
      const visible = this.visible.map((i) => i.key);
      const [a, b] = [visible.indexOf(this.lastClicked), visible.indexOf(key)].sort((x, y) => x - y);
      if (a >= 0) keys = visible.slice(a, b + 1);
    }
    for (const k of keys) (select ? this.selected.add(k) : this.selected.delete(k));
    if (select) this.lookUp(keys);
    this.lastClicked = key;
  }

  selectAll(): void {
    for (const i of this.visible) this.selected.add(i.key);
    this.lookUp(this.visible.map((i) => i.key));
  }

  /** Ticked thumbnails with a post behind them: fetch the post for the full-size files. */
  lookUp(keys: string[]): void {
    for (const key of keys) {
      const item = this.items.find((i) => i.key === key);
      if (item?.status === "thumb" && item.postUrl) void this.resolve(key);
    }
  }

  async resolve(key: string): Promise<void> {
    const item = this.items.find((i) => i.key === key);
    const rule = item && ruleById(item.site);
    if (!item?.postUrl || !rule?.lookup) return;
    const postUrl = item.postUrl;
    let queue = this.queues.get(rule.id);
    if (!queue) this.queues.set(rule.id, (queue = new LookupQueue(rule.lookupConcurrency ?? 2, rule.lookupDelayMs ?? 500)));
    this.update(key, { status: "resolving" });
    try {
      const resolved = await queue.add(async () => {
        await this.ensureSamePage();
        return rule.lookup!(postUrl, (u, h) => pageFetch(this.tabId, u, h));
      });
      if (!resolved.length) throw new Error("nothing found in the post");
      const wasSelected = this.selected.has(key);
      const before = new Set(this.items.map((i) => i.key));
      this.items = expandItem(this.items, key, resolved, rule.id);
      this.selected.delete(key);
      const fresh = this.items.filter((i) => !before.has(i.key));
      if (wasSelected) for (const r of resolved) this.selected.add(this.items.find((i) => i.aliases.includes(r.key))?.key ?? r.key);
      this.queueMeasure(fresh);
    } catch (e) {
      this.update(key, { status: "failed" });
      if (message(e) === SOURCE_TAB_GONE || message(e) === SOURCE_TAB_MOVED) this.error = message(e);
    }
  }

  selectNone(): void {
    for (const i of this.visible) this.selected.delete(i.key);
  }

  setFilters(patch: Partial<Filters>): void {
    this.filters = { ...this.filters, ...patch };
  }

  /** With "all sites" granted, scripting keeps working after the tab navigates: refuse to mix in another page. */
  private async ensureSamePage(): Promise<void> {
    if (!samePage(await tabUrl(this.tabId), this.page.url)) throw new Error(SOURCE_TAB_MOVED);
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore) return;
    this.loadingMore = true;
    this.stopRequested = false;
    this.error = null;
    let quietScans = 0;
    const self = await chrome.tabs.getCurrent();
    try {
      await this.ensureSamePage();
      // A hidden tab doesn't render, so lazy loading (IntersectionObserver, loading="lazy") never fires there.
      // Show the source tab while scrolling, then come back.
      await chrome.tabs.update(this.tabId, { active: true });
      for (let step = 0; step < LOAD_MORE_MAX_STEPS && !this.stopRequested; step++) {
        const { atEnd } = await scrollTab(this.tabId);
        const count = this.items.length;
        const scan = await scanTab(this.tabId);
        if (!samePage(scan.pageUrl, this.page.url)) throw new Error(SOURCE_TAB_MOVED);
        this.addItems(buildItems(scan, this.nextOrder()));
        quietScans = this.items.length === count ? quietScans + 1 : 0;
        if (atEnd || quietScans >= 2) break;
      }
    } catch (e) {
      this.error = message(e);
    } finally {
      this.loadingMore = false;
      if (self?.id !== undefined) await chrome.tabs.update(self.id, { active: true }).catch(() => {});
    }
  }

  setTileSize(px: number): void {
    this.tileSize = px;
    void chrome.storage.local.set({ tileSize: px });
  }

  stopLoading(): void {
    this.stopRequested = true;
  }

  private nextOrder(): number {
    return this.items.reduce((m, i) => Math.max(m, i.order + 1), 0);
  }
}
