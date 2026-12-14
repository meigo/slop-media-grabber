import type { FoundMedia, FoundSource, MediaKind } from "../shared/types";

// Runs inside the page (bundled into dist/scanner.js), so it may only import types.

const IMAGE_EXT = ["jpg", "jpeg", "png", "gif", "webp", "avif", "svg", "bmp", "tif", "tiff"];
const VIDEO_EXT = ["mp4", "webm", "mov", "m4v"];
const AUDIO_EXT = ["mp3", "m4a", "ogg", "wav", "flac"];
const STREAM_EXT = ["m3u8", "mpd"];
/** CSS backgrounds on elements no larger than this (both sides) are treated as icons. */
const SPRITE_BOX = 64;

function extensionOf(url: string): string {
  try {
    const path = new URL(url).pathname;
    const dot = path.lastIndexOf(".");
    return dot < 0 || dot < path.lastIndexOf("/") ? "" : path.slice(dot + 1).toLowerCase();
  } catch {
    return "";
  }
}

/** Kind of a media file judged by its extension, or null if it is not one. */
export function kindFromUrl(url: string): MediaKind | null {
  const ext = extensionOf(url);
  if (IMAGE_EXT.includes(ext)) return "image";
  if (VIDEO_EXT.includes(ext)) return "video";
  if (AUDIO_EXT.includes(ext)) return "audio";
  return null;
}

/** Only plain http(s) files and inline-SVG data URLs can be saved; streams and blobs can't. */
function saveable(url: string, source: FoundSource): boolean {
  // data: only for inline <svg> elements. An <img> with an SVG data URL is a lazy-load placeholder.
  if (url.startsWith("data:")) return source === "svg" && url.startsWith("data:image/svg+xml");
  if (!/^https?:/i.test(url)) return false;
  return !STREAM_EXT.includes(extensionOf(url));
}

/** Parses a srcset attribute. URLs may contain commas (e.g. Cloudinary), so split on structure, not on ",". */
export function parseSrcset(srcset: string): { url: string; width?: number }[] {
  const out: { url: string; width?: number }[] = [];
  let i = 0;
  while (i < srcset.length) {
    while (i < srcset.length && /[\s,]/.test(srcset[i])) i++;
    let start = i;
    while (i < srcset.length && !/\s/.test(srcset[i])) i++;
    let url = srcset.slice(start, i);
    let descriptor = "";
    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
    } else {
      start = i;
      while (i < srcset.length && srcset[i] !== ",") i++;
      descriptor = srcset.slice(start, i).trim();
    }
    if (!url) continue;
    const w = /^(\d+)w$/.exec(descriptor);
    out.push(w ? { url, width: Number(w[1]) } : { url });
  }
  return out;
}

export function scanDocument(doc: Document, win: Window): FoundMedia[] {
  const found = new Map<string, FoundMedia>();
  const base = doc.baseURI;

  const abs = (raw: string | null | undefined): string | null => {
    if (!raw) return null;
    try {
      return new URL(raw.trim(), base).href;
    } catch {
      return null;
    }
  };

  const postUrlOf = (el: Element): string | undefined => abs(el.closest("a[href]")?.getAttribute("href")) ?? undefined;

  const add = (raw: string | null | undefined, kind: MediaKind, source: FoundSource, el: Element | null, extra: Partial<FoundMedia> = {}) => {
    const url = raw?.startsWith("data:") ? raw : abs(raw);
    if (!url || !saveable(url, source)) return;
    const existing = found.get(url);
    if (existing) {
      existing.width ??= extra.width;
      existing.height ??= extra.height;
      // e.g. og:image (no element) that is also one of an img's srcset sizes: it belongs to that img.
      if (existing.group === undefined && extra.group !== undefined) existing.group = extra.group;
      return;
    }
    const item: FoundMedia = { url, kind, source, ...extra };
    if (el) {
      const postUrl = postUrlOf(el);
      if (postUrl && postUrl !== url) item.postUrl = postUrl;
    }
    for (const key of Object.keys(item) as (keyof FoundMedia)[]) if (item[key] === undefined) delete item[key];
    found.set(url, item);
  };

  const groups = new WeakMap<Element, number>();
  let nextGroup = 0;
  const groupOf = (el: Element) => {
    const key = el.closest("picture") ?? el;
    if (!groups.has(key)) groups.set(key, nextGroup++);
    return groups.get(key)!;
  };

  const size = (w: number, h: number) => (w > 0 && h > 0 ? { width: w, height: h } : {});

  for (const meta of doc.querySelectorAll('meta[property="og:image"], meta[name="twitter:image"], meta[property="og:video"]')) {
    const content = meta.getAttribute("content");
    const kind = meta.getAttribute("property") === "og:video" ? "video" : "image";
    add(content, kind, "meta", null);
  }

  for (const img of doc.querySelectorAll("img")) {
    const alt = img.getAttribute("alt") || undefined;
    const group = groupOf(img);
    add(img.currentSrc || img.getAttribute("src"), "image", "img", img, { ...size(img.naturalWidth, img.naturalHeight), alt, group });
    add(img.getAttribute("src"), "image", "img", img, { alt, group });
    for (const c of parseSrcset(img.getAttribute("srcset") ?? "")) add(c.url, "image", "srcset", img, { width: c.width, alt, group });
  }

  for (const source of doc.querySelectorAll("picture source[srcset]")) {
    const group = groupOf(source);
    for (const c of parseSrcset(source.getAttribute("srcset") ?? "")) add(c.url, "image", "picture", source, { width: c.width, group });
  }

  for (const media of doc.querySelectorAll<HTMLMediaElement>("video, audio")) {
    const kind: MediaKind = media.tagName === "VIDEO" ? "video" : "audio";
    const dims = { ...(media instanceof HTMLVideoElement ? size(media.videoWidth, media.videoHeight) : {}), group: groupOf(media) };
    add(media.getAttribute("src"), kind, kind, media, dims);
    if (media.currentSrc) add(media.currentSrc, kind, kind, media, dims);
    for (const s of media.querySelectorAll("source[src]")) add(s.getAttribute("src"), kind, kind, media, dims);
    if (media instanceof HTMLVideoElement) add(media.getAttribute("poster"), "image", "img", media);
  }

  for (const el of doc.querySelectorAll<HTMLElement>("body *")) {
    if (el.closest("svg")) continue;
    const bg = win.getComputedStyle(el).backgroundImage;
    if (!bg || bg === "none") continue;
    // Icons are drawn as backgrounds of small elements, often from one big sprite sheet: skip those.
    const box = el.getBoundingClientRect();
    if (box.width <= SPRITE_BOX && box.height <= SPRITE_BOX) continue;
    for (const m of bg.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/g)) add(m[2], "image", "css", el);
  }

  for (const svg of doc.querySelectorAll("svg")) {
    if (svg.parentElement?.closest("svg")) continue;
    // Mostly UI icons. Skip ones that aren't drawn (no size) and ones that only point into a sprite sheet:
    // saved on their own, both are empty.
    const rect = svg.getBoundingClientRect();
    const w = Number(svg.getAttribute("width")) || Math.round(rect.width);
    const h = Number(svg.getAttribute("height")) || Math.round(rect.height);
    if (!w || !h) continue;
    const drawn = [...svg.children].filter((c) => !["title", "desc", "defs", "style", "metadata"].includes(c.tagName.toLowerCase()));
    // <use> only (same-page or external sprite file): nothing left to draw once saved on its own.
    if (drawn.every((c) => c.tagName.toLowerCase() === "use")) continue;
    const clone = svg.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(clone.outerHTML);
    add(url, "image", "svg", svg, size(w, h));
  }

  for (const a of doc.querySelectorAll("a[href]")) {
    const url = abs(a.getAttribute("href"));
    const kind = url && kindFromUrl(url);
    if (url && kind) add(url, kind, "link", null);
  }

  return [...found.values()];
}
