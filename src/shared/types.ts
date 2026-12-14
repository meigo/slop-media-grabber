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
}

export interface ScanResult {
  pageUrl: string;
  title: string;
  host: string;
  items: FoundMedia[];
  atEnd: boolean;
}
