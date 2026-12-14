import type { FoundMedia, ResolvedMedia } from "../shared/types";

export interface Rewrite {
  key: string;
  /** Full-size URLs to try, best first. */
  candidates: string[];
  /** false: this is a thumbnail; a lookup on postUrl may find the real file. */
  full: boolean;
  postUrl?: string;
}

export type FetchText = (url: string, headers?: Record<string, string>) => Promise<string>;

export interface SiteRule {
  id: string;
  matches(host: string): boolean;
  /** null → fall back to the generic rule. */
  rewrite(found: FoundMedia, pageUrl: string): Rewrite | null;
  /** Fetches the post behind a thumbnail and returns every full-size file in it. */
  lookup?(postUrl: string, fetchText: FetchText): Promise<ResolvedMedia[]>;
  lookupConcurrency?: number;
  lookupDelayMs?: number;
}
