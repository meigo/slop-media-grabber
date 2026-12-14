import type { MediaItem } from "../../src/shared/types";

export const item = (over: Partial<MediaItem> = {}): MediaItem => ({
  key: over.key ?? "k",
  aliases: [over.key ?? "k"],
  kind: "image",
  site: "x.com",
  displayUrl: "https://x.com/a.jpg",
  candidates: [over.url ?? "https://x.com/a.jpg"],
  url: "https://x.com/a.jpg",
  status: "full",
  order: 0,
  ...over,
});
