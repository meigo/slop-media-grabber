import type { MediaItem, MediaKind } from "../shared/types";

export type ResolutionFilter = "all" | "full" | "thumb";

export interface Filters {
  kinds: Set<MediaKind>;
  /** Hide images and videos whose longer side is smaller (unknown sizes pass). */
  minSize: number;
  resolution: ResolutionFilter;
}

export const DEFAULT_FILTERS: Filters = {
  kinds: new Set<MediaKind>(["image", "video", "audio"]),
  minSize: 200,
  resolution: "all",
};

export const MIN_SIZE_OPTIONS = [0, 100, 200, 400, 800];

export function passes(item: MediaItem, f: Filters): boolean {
  if (!f.kinds.has(item.kind)) return false;
  if (f.resolution === "full" && item.status !== "full") return false;
  if (f.resolution === "thumb" && item.status !== "thumb" && item.status !== "failed") return false;
  if (item.kind !== "audio" && item.width !== undefined) {
    if (Math.max(item.width, item.height ?? 0) < f.minSize) return false;
  }
  return true;
}

export function visibleItems(items: MediaItem[], f: Filters): MediaItem[] {
  return items.filter((i) => passes(i, f));
}

/** On open: tick what is already full size and passes the filters; thumbnails wait for the user. */
export function initialSelection(items: MediaItem[], f: Filters): Set<string> {
  return new Set(items.filter((i) => i.status === "full" && passes(i, f)).map((i) => i.key));
}
