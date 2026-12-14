import { rewriteFound } from "../rules/index";
import type { FoundMedia, MediaItem, ResolvedMedia, ScanResult } from "../shared/types";

const area = (i: { width?: number; height?: number }) => (i.width ?? 0) * (i.height ?? i.width ?? 0);

/** b is bigger than a: by area when both have width and height, else by width (srcset finds have only a width). */
function bigger(b: MediaItem, a: MediaItem): boolean {
  const full = (i: MediaItem) => i.width !== undefined && i.height !== undefined;
  if (full(a) && full(b)) return area(b) > area(a);
  return (b.width ?? 0) > (a.width ?? 0);
}
const unique = (xs: string[]) => [...new Set(xs)];

/** Folds incoming into existing: same picture → keep the larger version, the existing tile's place and look. */
function mergeOne(a: MediaItem, b: MediaItem): MediaItem {
  const merged: MediaItem = { ...a, aliases: unique([...a.aliases, ...b.aliases]) };
  // A full-size copy beats a thumbnail even before its size is known (e.g. Flickr's hidden hi-res copy).
  const upgrade = b.status === "full" && a.status !== "full";
  if (upgrade || bigger(b, a)) {
    merged.url = b.url;
    merged.candidates = unique([...b.candidates, ...a.candidates]);
    // Same file seen again with less size information (srcset: width only): keep what was measured.
    const sameFile = b.url === a.url && b.height === undefined;
    merged.width = sameFile ? a.width : b.width;
    merged.height = sameFile ? a.height : b.height;
  }
  if (b.status === "full" && a.status !== "full") {
    merged.status = "full";
    delete merged.postUrl;
  }
  return merged;
}

/** Applies a measurement unless the item has moved on to another URL since it started (a lookup or merge upgraded it). */
export function applyMeasured(
  items: MediaItem[],
  key: string,
  startedUrl: string,
  r: Pick<MediaItem, "url" | "width" | "height">,
): MediaItem[] {
  const current = items.find((i) => i.key === key);
  if (!current || current.url !== startedUrl) return items;
  return items.map((i) => (i === current ? { ...i, ...r } : i));
}

export function mergeItems(existing: MediaItem[], incoming: MediaItem[]): MediaItem[] {
  const out = [...existing];
  for (const item of incoming) {
    const i = out.findIndex((o) => o.aliases.some((k) => item.aliases.includes(k)));
    if (i < 0) out.push(item);
    else out[i] = mergeOne(out[i], item);
  }
  return out;
}

function clusterOf(members: FoundMedia[], scan: ScanResult): MediaItem {
  const rewritten = members.map((f) => ({ f, r: rewriteFound(f, scan.pageUrl, scan.host) }));
  // Largest known size wins; with no sizes, prefer a member a rule upgraded (its first candidate isn't itself).
  const largest = [...rewritten].sort((x, y) => area(y.f) - area(x.f))[0];
  const best =
    area(largest.f) > 0 ? largest : (rewritten.find((m) => m.r.candidates[0] !== m.f.url) ?? rewritten[0]);
  const sizeIsOfUrl = best.r.candidates[0] === best.f.url;
  const item: MediaItem = {
    key: best.r.key,
    aliases: unique(rewritten.map((m) => m.r.key)),
    kind: best.f.kind,
    site: best.r.rule?.id ?? scan.host.replace(/^www\./, ""),
    displayUrl: members[0].url,
    candidates: unique([...best.r.candidates, ...rewritten.flatMap((m) => m.r.candidates)]),
    url: best.r.candidates[0],
    status: best.r.full ? "full" : "thumb",
    order: 0,
  };
  if (sizeIsOfUrl && best.f.width !== undefined) item.width = best.f.width;
  if (sizeIsOfUrl && best.f.height !== undefined) item.height = best.f.height;
  const post = rewritten.find((m) => !m.r.full && m.r.postUrl);
  if (item.status === "thumb" && post) item.postUrl = post.r.postUrl;
  return item;
}

export function buildItems(scan: ScanResult, startOrder: number): MediaItem[] {
  const clusters = new Map<string, FoundMedia[]>();
  scan.items.forEach((f, i) => {
    const id = f.group !== undefined ? `g${f.group}` : `f${i}`;
    clusters.set(id, [...(clusters.get(id) ?? []), f]);
  });
  const items = mergeItems([], [...clusters.values()].map((m) => clusterOf(m, scan)));
  return items.map((item, i) => ({ ...item, order: startOrder + i }));
}

/** Replaces the tile `key` with the files a lookup found; ones already in the list merge into their tile. */
export function expandItem(items: MediaItem[], key: string, resolved: ResolvedMedia[], site: string): MediaItem[] {
  const at = items.findIndex((i) => i.key === key);
  if (at < 0) return items;
  const order = items[at].order;
  const before = items.slice(0, at);
  const after = items.slice(at + 1);
  const added: MediaItem[] = [];
  const replaced = items[at].aliases;
  for (const [n, r] of resolved.entries()) {
    const item: MediaItem = {
      key: r.key,
      // The first file also answers to the thumbnail's keys, so a later scan that sees the thumbnail again merges into it.
      aliases: n === 0 ? [r.key, ...replaced.filter((k) => k !== r.key)] : [r.key],
      kind: r.kind,
      site,
      displayUrl: r.candidates[0],
      candidates: r.candidates,
      url: r.candidates[0],
      status: "full",
      order,
    };
    if (r.width !== undefined) item.width = r.width;
    if (r.height !== undefined) item.height = r.height;
    const other = [...before, ...after].find((o) => o.aliases.includes(r.key));
    if (other) {
      const merged = mergeOne(other, item);
      const replace = (list: MediaItem[]) => list.map((o) => (o === other ? merged : o));
      before.splice(0, before.length, ...replace(before));
      after.splice(0, after.length, ...replace(after));
    } else added.push(item);
  }
  return [...before, ...added, ...after];
}
