import type { SiteRule } from "./types";

// Images: https://cdnX.artstation.com/p/assets/<images|covers>/images/012/345/678/<size>/<name>?<ts>
// size = micro_square, small_square, smaller_square, small, medium, large, 4k (4k only for big uploads).
// A project's images come from https://www.artstation.com/projects/<hash>.json → assets[].image_url (large).
// Checked 2026-12-14 (URL scheme); the JSON fixture is hand-written, not captured.
const ASSET = /^(https:\/\/cdn\w*\.artstation\.com\/p\/assets\/(images|covers)\/images\/(\d{3}\/\d{3}\/\d{3}))\/[a-z0-9_]+\/([^?#]+)(\?[^#]*)?/i;
const PROJECT = /^https:\/\/(?:www\.)?artstation\.com\/artwork\/([A-Za-z0-9]+)/;

const sized = (base: string, size: string, name: string, query = "") => `${base}/${size}/${name}${query}`;

interface ProjectJson {
  assets?: { asset_type?: string; has_image?: boolean; image_url?: string; width?: number; height?: number }[];
}

export const artstation: SiteRule = {
  id: "artstation",
  matches: (host) => host === "artstation.com" || host.endsWith(".artstation.com"),
  lookupConcurrency: 2,
  lookupDelayMs: 500,

  rewrite(found) {
    const m = ASSET.exec(found.url);
    if (!m) return null;
    const [, base, type, id, name, query] = m;
    if (type === "covers") {
      const candidates = [sized(base, "large", name, query)];
      const postUrl = found.postUrl && PROJECT.test(found.postUrl) ? found.postUrl : undefined;
      return postUrl ? { key: `as-cover:${id}`, candidates, full: false, postUrl } : { key: `as-cover:${id}`, candidates, full: true };
    }
    return { key: `as:${id}`, candidates: [sized(base, "4k", name, query), sized(base, "large", name, query)], full: true };
  },

  async lookup(postUrl, fetchText) {
    const hash = PROJECT.exec(postUrl)?.[1];
    if (!hash) throw new Error("not an ArtStation project link");
    const project = JSON.parse(await fetchText(`https://www.artstation.com/projects/${hash}.json`)) as ProjectJson;
    return (project.assets ?? []).flatMap((a) => {
      if (a.asset_type !== "image" || !a.image_url) return [];
      const r = this.rewrite({ url: a.image_url, kind: "image", source: "img" }, postUrl);
      return r ? [{ key: r.key, kind: "image" as const, candidates: r.candidates, width: a.width, height: a.height }] : [];
    });
  },
};
