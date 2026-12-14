import type { SiteRule } from "./types";

// Photos: https://live.staticflickr.com/<server>/<id>_<secret>[_<size>].jpg
// Sizes up to _b (1024 px) share the secret; _h, _k, _3k… and _o use their own secrets, so they can't be
// derived from a thumbnail. The photo page embeds every size as JSON: "sizes":{"data":{"o":{"data":{"displayUrl",…}}}}.
// Checked 2026-12-14 against tests/fixtures/flickr/photo-page.html.
const PHOTO = /^https:\/\/(?:live|farm\d+)\.staticflickr\.com\/(\d+)\/(\d+)_([0-9a-f]+)(?:_([a-z0-9]+))?\.(jpg|png|gif)/i;
const PAGE = /^https:\/\/(?:www\.)?flickr\.com\/photos\/[^/]+\/(\d+)/;
const SHARED_SECRET_SIZES = new Set(["", "s", "q", "t", "m", "n", "w", "z", "c", "b", "sq"]);

interface Size {
  displayUrl?: string;
  url?: string;
  width?: number;
  height?: number;
}

/** The JSON object starting at `start` (string-aware brace matching). */
function objectAt(text: string, start: number): string | null {
  let depth = 0;
  let inString = false;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(start, i + 1);
  }
  return null;
}

function sizesFor(html: string, photoId: string): Size[] {
  const marker = '"sizes":';
  for (let at = html.indexOf(marker); at >= 0; at = html.indexOf(marker, at + 1)) {
    const json = objectAt(html, at + marker.length);
    if (!json || !json.includes(photoId)) continue;
    try {
      const parsed = JSON.parse(json) as { data?: Record<string, { data?: Size }> };
      const sizes = Object.values(parsed.data ?? {}).flatMap((s) => (s.data ? [s.data] : []));
      if (sizes.some((s) => (s.displayUrl ?? s.url ?? "").includes(`/${photoId}_`))) return sizes;
    } catch {
      // not the block we want
    }
  }
  return [];
}

const absolute = (url: string) => (url.startsWith("//") ? "https:" + url : url);

export const flickr: SiteRule = {
  id: "flickr",
  matches: (host) => /(^|\.)flickr\.com$/.test(host) || /(^|\.)staticflickr\.com$/.test(host),
  lookupConcurrency: 2,
  lookupDelayMs: 500,

  rewrite(found, pageUrl) {
    const m = PHOTO.exec(found.url);
    if (!m) return null;
    const [, server, id, secret, size = "", ext] = m;
    const key = `flickr:${id}`;
    if (!SHARED_SECRET_SIZES.has(size.toLowerCase())) return { key, candidates: [found.url], full: true };
    // _b first; the size the page showed as the fallback (photos under 1024 px have no _b file).
    const candidates = [...new Set([`https://live.staticflickr.com/${server}/${id}_${secret}_b.${ext}`, found.url])];
    const post = [found.postUrl, pageUrl].find((u) => u && PAGE.exec(u)?.[1] === id);
    return post ? { key, candidates, full: false, postUrl: post } : { key, candidates, full: true };
  },

  async lookup(postUrl, fetchText) {
    const id = PAGE.exec(postUrl)?.[1];
    if (!id) throw new Error("not a Flickr photo page");
    const sizes = sizesFor(await fetchText(postUrl), id)
      .filter((s) => s.displayUrl ?? s.url)
      .sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0));
    if (!sizes.length) throw new Error("no sizes found on the photo page");
    return [
      {
        key: `flickr:${id}`,
        kind: "image",
        candidates: sizes.slice(0, 3).map((s) => absolute(s.displayUrl ?? s.url!)),
        width: sizes[0].width,
        height: sizes[0].height,
      },
    ];
  },
};
