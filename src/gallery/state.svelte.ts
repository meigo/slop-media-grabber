import { SvelteSet } from "svelte/reactivity";
import { DEFAULT_FILTERS, initialSelection, visibleItems, type Filters } from "../core/filters";
import { sanitizeFolderName } from "../core/filenames";
import { buildItems, mergeItems } from "../core/items";
import { scanTab, scrollTab } from "../chrome/tab";
import type { MediaItem } from "../shared/types";
import { measure } from "./measure";

const MEASURE_CONCURRENCY = 6;
const LOAD_MORE_MAX_STEPS = 20;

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

  visible = $derived(visibleItems(this.items, this.filters));
  /** What Save writes: ticked and currently shown. */
  toSave = $derived(this.visible.filter((i) => this.selected.has(i.key)));

  private stopRequested = false;
  private lastClicked: string | null = null;
  private measured = new Set<string>();
  private measureQueue: string[] = [];
  private measuring = 0;

  constructor(tabId: number) {
    this.tabId = tabId;
  }

  async init(): Promise<void> {
    try {
      const scan = await scanTab(this.tabId);
      this.page = { title: scan.title, host: scan.host, url: scan.pageUrl };
      this.folderName = sanitizeFolderName(scan.title, scan.host || "page");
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
    this.queueMeasure(fresh);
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
        if (r) this.update(key, r);
      }
    } finally {
      this.measuring--;
      if (this.measureQueue.length) void this.measureNext();
    }
  }

  toggle(key: string, shift: boolean): void {
    const select = !this.selected.has(key);
    if (shift && this.lastClicked) {
      const keys = this.visible.map((i) => i.key);
      const [a, b] = [keys.indexOf(this.lastClicked), keys.indexOf(key)].sort((x, y) => x - y);
      if (a >= 0) {
        for (const k of keys.slice(a, b + 1)) (select ? this.selected.add(k) : this.selected.delete(k));
        this.lastClicked = key;
        return;
      }
    }
    if (select) this.selected.add(key);
    else this.selected.delete(key);
    this.lastClicked = key;
  }

  selectAll(): void {
    for (const i of this.visible) this.selected.add(i.key);
  }

  selectNone(): void {
    for (const i of this.visible) this.selected.delete(i.key);
  }

  setFilters(patch: Partial<Filters>): void {
    this.filters = { ...this.filters, ...patch };
  }

  async loadMore(): Promise<void> {
    if (this.loadingMore) return;
    this.loadingMore = true;
    this.stopRequested = false;
    this.error = null;
    let quietScans = 0;
    try {
      for (let step = 0; step < LOAD_MORE_MAX_STEPS && !this.stopRequested; step++) {
        const { atEnd } = await scrollTab(this.tabId);
        const count = this.items.length;
        const scan = await scanTab(this.tabId);
        this.addItems(buildItems(scan, this.nextOrder()));
        quietScans = this.items.length === count ? quietScans + 1 : 0;
        if (atEnd || quietScans >= 2) break;
      }
    } catch (e) {
      this.error = message(e);
    } finally {
      this.loadingMore = false;
    }
  }

  stopLoading(): void {
    this.stopRequested = true;
  }

  private nextOrder(): number {
    return this.items.reduce((m, i) => Math.max(m, i.order + 1), 0);
  }
}
