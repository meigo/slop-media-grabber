import { kindFromUrl } from "../scanner/scan";
import type { FoundMedia } from "../shared/types";
import type { Rewrite } from "./types";

const SIZE_PARAMS = new Set(["w", "h", "width", "height", "size", "resize", "fit", "quality", "q"]);

/** Same picture at different sizes → same key: host + path without a -WxH suffix or size query params. */
export function genericKey(url: string): string {
  if (url.startsWith("data:")) return url;
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/-\d+x\d+(?=\.[a-z0-9]+$)/i, "");
    const params = [...u.searchParams].filter(([k]) => !SIZE_PARAMS.has(k.toLowerCase()));
    params.sort(([a], [b]) => a.localeCompare(b));
    const query = params.length ? "?" + new URLSearchParams(params).toString() : "";
    return u.host + path + query;
  } catch {
    return url;
  }
}

export function genericRewrite(found: FoundMedia): Rewrite {
  if (found.postUrl && kindFromUrl(found.postUrl) === found.kind) {
    return { key: genericKey(found.postUrl), candidates: [found.postUrl, found.url], full: true };
  }
  return { key: genericKey(found.url), candidates: [found.url], full: true };
}
