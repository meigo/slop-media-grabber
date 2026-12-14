import type { MediaKind, ResolvedMedia } from "../shared/types";
import type { SiteRule } from "./types";

// Images come from signed CDN URLs (scontent-*.cdninstagram.com, instagram.*.fna.fbcdn.net). Sizes of one
// picture differ only in the query (stp=…), so the file name is the key. The full set of a post (every
// carousel slide, videos) comes from the endpoint Instagram's own web app uses:
//   GET https://www.instagram.com/api/v1/media/<media id>/info/   with header X-IG-App-ID: 936619743392459
// run inside the user's logged-in tab. Unofficial: expect to fix this when Instagram changes it.
// URL scheme checked 2026-12-14; the JSON fixtures are hand-written, not captured.
const APP_ID = "936619743392459";
const POST = /^https:\/\/(?:www\.)?instagram\.com\/(?:[^/]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/;
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

const isCdn = (host: string) => /^scontent[a-z0-9-]*\.cdninstagram\.com$/.test(host) || /^instagram\.[a-z0-9-]+\.fna\.fbcdn\.net$/.test(host);

/** Post shortcode → numeric media id (base64url digits). Private-post codes carry extra characters after the first 11. */
export function shortcodeToMediaId(code: string): string {
  let id = 0n;
  for (const c of code.slice(0, 11)) id = id * 64n + BigInt(ALPHABET.indexOf(c));
  return id.toString();
}

function fileKey(url: string): string | null {
  try {
    const u = new URL(url);
    if (!isCdn(u.host)) return null;
    const name = u.pathname.slice(u.pathname.lastIndexOf("/") + 1);
    return /\.(jpe?g|png|webp|heic|mp4)$/i.test(name) ? `ig:${name}` : null;
  } catch {
    return null;
  }
}

interface Version {
  url?: string;
  width?: number;
  height?: number;
}
interface Media {
  media_type?: number;
  image_versions2?: { candidates?: Version[] };
  video_versions?: Version[];
  carousel_media?: Media[];
}

function resolved(versions: Version[], kind: MediaKind): ResolvedMedia | null {
  const sorted = versions.filter((v) => v.url).sort((a, b) => (b.width ?? 0) * (b.height ?? 0) - (a.width ?? 0) * (a.height ?? 0));
  const key = sorted[0] && fileKey(sorted[0].url!);
  if (!key) return null;
  return { key, kind, candidates: sorted.slice(0, 2).map((v) => v.url!), width: sorted[0].width, height: sorted[0].height };
}

function mediaOf(m: Media): ResolvedMedia[] {
  if (m.carousel_media?.length) return m.carousel_media.flatMap(mediaOf);
  const r = m.video_versions?.length ? resolved(m.video_versions, "video") : resolved(m.image_versions2?.candidates ?? [], "image");
  return r ? [r] : [];
}

export const instagram: SiteRule = {
  id: "instagram",
  matches: (host) => /(^|\.)instagram\.com$/.test(host) || host.endsWith(".cdninstagram.com") || isCdn(host),
  lookupConcurrency: 1,
  lookupDelayMs: 1500,

  rewrite(found, pageUrl) {
    const key = fileKey(found.url);
    if (!key) return null;
    // A thumbnail of another post (a grid, or "More posts" under a post) needs a lookup; the viewed post's own picture doesn't.
    const linked = found.postUrl ? POST.exec(found.postUrl)?.[1] : undefined;
    if (found.postUrl && linked && linked !== POST.exec(pageUrl)?.[1]) {
      return { key, candidates: [found.url], full: false, postUrl: found.postUrl };
    }
    return { key, candidates: [found.url], full: true };
  },

  async lookup(postUrl, fetchText) {
    const code = POST.exec(postUrl)?.[1];
    if (!code) throw new Error("not an Instagram post link");
    const text = await fetchText(`https://www.instagram.com/api/v1/media/${shortcodeToMediaId(code)}/info/`, { "X-IG-App-ID": APP_ID });
    const info = JSON.parse(text) as { items?: Media[] };
    return (info.items ?? []).flatMap(mediaOf);
  },
};
