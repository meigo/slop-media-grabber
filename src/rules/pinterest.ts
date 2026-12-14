import type { SiteRule } from "./types";

// Pin images: https://i.pinimg.com/<size>/ab/cd/ef/<hash>.<ext>, size = 236x, 474x, 736x, 75x75_RS, originals…
// "originals" is the uploaded file; it can have another extension than the resized copies, so 736x is the fallback.
// Checked 2026-12-14.
const PIN = /^https:\/\/i\.pinimg\.com\/[^/]+\/([0-9a-f]{2}\/[0-9a-f]{2}\/[0-9a-f]{2})\/([0-9a-f]+)\.(\w+)/i;

export const pinterest: SiteRule = {
  id: "pinterest",
  matches: (host) => /(^|\.)pinterest\.[a-z.]+$/.test(host) || host === "i.pinimg.com",
  rewrite(found) {
    const m = PIN.exec(found.url);
    if (!m) return null;
    const [, dirs, hash, ext] = m;
    return {
      key: `pin:${hash}`,
      candidates: [`https://i.pinimg.com/originals/${dirs}/${hash}.${ext}`, `https://i.pinimg.com/736x/${dirs}/${hash}.${ext}`],
      full: true,
    };
  },
};
