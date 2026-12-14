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

/** Tries the candidates best-first; the first that loads gives the URL and its real size. null: none loaded. */
export async function measure(item: MediaItem): Promise<Measured | null> {
  if (item.kind === "audio") return { url: item.candidates[0] };
  for (const url of item.candidates) {
    const r = item.kind === "video" ? await loadVideo(url) : await loadImage(url);
    if (r) return r;
  }
  return null;
}
