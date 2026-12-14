export type MediaKind = "image" | "video" | "audio";

export type FoundSource = "img" | "srcset" | "picture" | "css" | "video" | "audio" | "svg" | "meta" | "link";

/** One raw find on the page, before site rules and merging. */
export interface FoundMedia {
  /** Absolute URL (inline SVG: a data: URL). */
  url: string;
  kind: MediaKind;
  source: FoundSource;
  /** Natural or declared size if known (srcset: the w descriptor). */
  width?: number;
  height?: number;
  /** href of the nearest enclosing <a>, absolute. */
  postUrl?: string;
  alt?: string;
  /** Finds from the same element (an img's src and srcset sizes, a picture's sources) share a group. */
  group?: number;
}

export interface ScanResult {
  pageUrl: string;
  title: string;
  host: string;
  items: FoundMedia[];
  atEnd: boolean;
}

export type ItemStatus = "full" | "thumb" | "resolving" | "failed";

/** A full-size file a site lookup found. */
export interface ResolvedMedia {
  key: string;
  kind: MediaKind;
  /** URLs to try, best first. */
  candidates: string[];
  width?: number;
  height?: number;
}

/** One tile: every variant of one picture, merged. */
export interface MediaItem {
  key: string;
  /** Every key this picture has been seen under; merging matches on any of them. */
  aliases: string[];
  kind: MediaKind;
  /** Rule id, or the page host for the generic rule. Used in file names and lookup queues. */
  site: string;
  /** What the page showed; used for the tile. */
  displayUrl: string;
  /** Full-size URLs to try, best first. */
  candidates: string[];
  /** Chosen URL (candidates[0] until measured). */
  url: string;
  width?: number;
  height?: number;
  status: ItemStatus;
  /** Set when a lookup can upgrade this item. */
  postUrl?: string;
  /** First-seen order on the page. */
  order: number;
}
