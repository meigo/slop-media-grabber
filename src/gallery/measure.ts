import type { MediaItem } from "../shared/types";

type Measured = Pick<MediaItem, "url" | "width" | "height">;

const TIMEOUT_MS = 20_000;

function loadImage(url: string): Promise<Measured | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (r: Measured | null) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(r);
    };
    const timer = setTimeout(() => done(null), TIMEOUT_MS);
    img.onload = () => done(img.naturalWidth ? { url, width: img.naturalWidth, height: img.naturalHeight } : null);
    img.onerror = () => done(null);
    img.src = url;
  });
}

function loadVideo(url: string): Promise<Measured | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const done = (r: Measured | null) => {
      clearTimeout(timer);
      video.removeAttribute("src");
      video.load();
      resolve(r);
    };
    const timer = setTimeout(() => done(null), TIMEOUT_MS);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => done({ url, width: video.videoWidth, height: video.videoHeight });
    video.onerror = () => done(null);
    video.src = url;
  });
}

type Loader = (url: string, kind: MediaItem["kind"]) => Promise<Measured | null>;

const loadAny: Loader = (url, kind) => (kind === "video" ? loadVideo(url) : loadImage(url));
const area = (m: { width?: number; height?: number }) => (m.width ?? 0) * (m.height ?? 0);

/**
 * Tries the candidates best-first; the first that loads gives the URL and its real size. If it turns out
 * smaller than the size the item was listed with (Flickr serves a 1024 px file at the "original" URL when
 * originals are off), the other candidates are tried too and the largest wins. null: none loaded.
 */
export async function measureWith(item: MediaItem, load: Loader): Promise<Measured | null> {
  const expected = area(item);
  let best: Measured | null = null;
  for (const url of item.candidates) {
    const r = await load(url, item.kind);
    if (r && (!best || area(r) > area(best))) best = r;
    if (best && (!expected || area(best) >= expected)) break;
  }
  return best;
}

export async function measure(item: MediaItem): Promise<Measured | null> {
  if (item.kind === "audio") return { url: item.candidates[0] };
  return measureWith(item, loadAny);
}
