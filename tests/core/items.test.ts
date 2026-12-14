import { afterEach, describe, expect, it } from "vitest";
import { buildItems, expandItem, mergeItems } from "../../src/core/items";
import { item } from "./helpers";
import { clearRules, registerRule } from "../../src/rules/index";
import type { FoundMedia, ScanResult } from "../../src/shared/types";

const scan = (items: FoundMedia[], host = "x.com"): ScanResult => ({
  pageUrl: `https://${host}/page`,
  title: "T",
  host,
  items,
  atEnd: false,
});
const img = (url: string, extra: Partial<FoundMedia> = {}): FoundMedia => ({ url, kind: "image", source: "img", ...extra });

afterEach(() => clearRules());

describe("buildItems", () => {
  it("one element's src and srcset sizes become one item, largest chosen", () => {
    const items = buildItems(
      scan([
        img("https://x.com/a.jpg", { group: 1 }),
        img("https://x.com/a-300.jpg", { group: 1, width: 300, source: "srcset" }),
        img("https://x.com/a-1200.jpg", { group: 1, width: 1200, source: "srcset" }),
      ]),
      0,
    );
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://x.com/a-1200.jpg");
    expect(items[0].displayUrl).toBe("https://x.com/a.jpg");
    expect(items[0].width).toBe(1200);
    expect(items[0].status).toBe("full");
  });

  it("same key from different elements merges, keeping the largest", () => {
    const items = buildItems(
      scan([img("https://x.com/b-300x200.jpg", { width: 300, height: 200 }), img("https://x.com/b.jpg", { width: 1500, height: 1000 })]),
      0,
    );
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://x.com/b.jpg");
    expect(items[0].displayUrl).toBe("https://x.com/b-300x200.jpg");
  });

  it("thumbnail linking to its big file merges with the link's own find", () => {
    const items = buildItems(
      scan([img("https://x.com/s.png", { postUrl: "https://x.com/big.png" }), img("https://x.com/big.png", { source: "link" })]),
      0,
    );
    expect(items).toHaveLength(1);
    expect(items[0].url).toBe("https://x.com/big.png");
    expect(items[0].displayUrl).toBe("https://x.com/s.png");
  });

  it("rule with full:false yields status thumb and postUrl", () => {
    registerRule({
      id: "stub",
      matches: (h) => h === "stub.com",
      rewrite: (found) => ({ key: "stub:" + found.url, candidates: [found.url], full: false, postUrl: "https://stub.com/p/1" }),
    });
    const [item] = buildItems(scan([img("https://cdn.stub.com/t.jpg")], "stub.com"), 0);
    expect(item).toMatchObject({ status: "thumb", postUrl: "https://stub.com/p/1", site: "stub" });
  });

  it("assigns increasing order from startOrder", () => {
    const items = buildItems(scan([img("https://x.com/1.jpg"), img("https://x.com/2.jpg")]), 10);
    expect(items.map((i) => i.order)).toEqual([10, 11]);
  });
});

describe("mergeItems", () => {
  it("merge across scans keeps one tile and its order", () => {
    const first = buildItems(scan([img("https://x.com/a.jpg"), img("https://x.com/b.jpg")]), 0);
    const second = buildItems(scan([img("https://x.com/b.jpg", { width: 2000, height: 1000 }), img("https://x.com/c.jpg")]), 2);
    const merged = mergeItems(first, second);
    expect(merged.map((i) => i.key)).toEqual(["x.com/a.jpg", "x.com/b.jpg", "x.com/c.jpg"]);
    expect(merged[1].width).toBe(2000);
  });

  it("an item whose largest size changed between scans still merges (shared alias)", () => {
    const first = buildItems(scan([img("https://x.com/a.jpg", { group: 1 }), img("https://x.com/a-300.jpg", { group: 1, width: 300 })]), 0);
    const second = buildItems(
      scan([img("https://x.com/a.jpg", { group: 7 }), img("https://x.com/a-1200.jpg", { group: 7, width: 1200 })]),
      5,
    );
    const merged = mergeItems(first, second);
    expect(merged).toHaveLength(1);
    expect(merged[0].url).toBe("https://x.com/a-1200.jpg");
  });

  it("keeps user-visible fields of the existing item when incoming is not larger", () => {
    const first = buildItems(scan([img("https://x.com/a.jpg", { width: 900, height: 900 })]), 0);
    const second = buildItems(scan([img("https://x.com/a-100x100.jpg", { width: 100, height: 100 })]), 3);
    const merged = mergeItems(first, second);
    expect(merged).toEqual(first);
  });
});

describe("expandItem", () => {
  const base = () =>
    buildItems(scan([img("https://x.com/1.jpg"), img("https://x.com/2.jpg"), img("https://x.com/3.jpg")]), 0);

  it("replaces one tile with N full tiles in its slot", () => {
    const items = expandItem(
      base(),
      "x.com/2.jpg",
      [
        { key: "p:a", kind: "image", candidates: ["https://x.com/a.jpg"], width: 10, height: 10 },
        { key: "p:b", kind: "image", candidates: ["https://x.com/b.jpg"] },
        { key: "p:c", kind: "video", candidates: ["https://x.com/c.mp4"] },
      ],
      "p",
    );
    expect(items.map((i) => i.key)).toEqual(["x.com/1.jpg", "p:a", "p:b", "p:c", "x.com/3.jpg"]);
    expect(items.slice(1, 4).every((i) => i.status === "full" && i.site === "p")).toBe(true);
    expect(items[1]).toMatchObject({ url: "https://x.com/a.jpg", width: 10, height: 10 });
    expect(items[3].kind).toBe("video");
  });

  it("a resolved key that already exists merges instead of duplicating", () => {
    const items = expandItem(
      base(),
      "x.com/2.jpg",
      [{ key: "x.com/3.jpg", kind: "image", candidates: ["https://x.com/3-big.jpg"], width: 3000, height: 2000 }],
      "p",
    );
    expect(items.map((i) => i.key)).toEqual(["x.com/1.jpg", "x.com/3.jpg"]);
    expect(items[1]).toMatchObject({ url: "https://x.com/3-big.jpg", status: "full" });
  });
});

describe("review fixes", () => {
  it("a looked-up thumbnail seen again by Load more merges into its first file, not a new tile", () => {
    registerRule({
      id: "stub",
      matches: (h) => h === "stub.com",
      rewrite: (found) => ({ key: "cover:" + found.url, candidates: [found.url], full: false, postUrl: "https://stub.com/p/1" }),
    });
    const s = scan([img("https://stub.com/cover.jpg")], "stub.com");
    let items = buildItems(s, 0);
    items = expandItem(items, items[0].key, [{ key: "img:1", kind: "image", candidates: ["https://stub.com/1.jpg"] }], "stub");
    const again = mergeItems(items, buildItems(s, 5));
    expect(again.map((i) => i.key)).toEqual(["img:1"]);
    expect(again[0].status).toBe("full");
  });
});

describe("flickr regression", () => {
  it("when a full-size copy merges into a thumbnail, the tile takes the full-size url even if its size is unknown", () => {
    const thumb = item({ key: "flickr:1", url: "https://x.com/1_b.jpg", candidates: ["https://x.com/1_b.jpg"], width: 1024, height: 763, status: "thumb", postUrl: "https://x.com/p/1" });
    const full = item({ key: "flickr:1", url: "https://x.com/1_k.jpg", candidates: ["https://x.com/1_k.jpg"], status: "full" });
    const [merged] = mergeItems([thumb], [full]);
    expect(merged).toMatchObject({ status: "full", url: "https://x.com/1_k.jpg" });
    expect(merged.candidates).toEqual(["https://x.com/1_k.jpg", "https://x.com/1_b.jpg"]);
    expect(merged.width).toBeUndefined();
    expect(merged.postUrl).toBeUndefined();
  });
});

describe("review 2: sizes and stale measurements", () => {
  it("#8 a width-only rescan of the same url keeps the measured height", () => {
    const measured = item({ key: "k", url: "https://x.com/a-1600.jpg", width: 1600, height: 900 });
    const rescan = item({ key: "k", url: "https://x.com/a-1600.jpg", width: 1600 });
    expect(mergeItems([measured], [rescan])[0]).toMatchObject({ width: 1600, height: 900 });
  });
  it("#8 width-only finds still compare by width", () => {
    const small = item({ key: "k", url: "https://x.com/a-400.jpg", width: 400 });
    const big = item({ key: "k", url: "https://x.com/a-1600.jpg", width: 1600 });
    expect(mergeItems([small], [big])[0].url).toBe("https://x.com/a-1600.jpg");
  });
  it("#3 a measurement started on a url the item no longer has is dropped", async () => {
    const { applyMeasured } = await import("../../src/core/items");
    const upgraded = [item({ key: "flickr:1", url: "https://x.com/1_k.jpg", candidates: ["https://x.com/1_k.jpg"] })];
    const out = applyMeasured(upgraded, "flickr:1", "https://x.com/1_b.jpg", { url: "https://x.com/1_b.jpg", width: 1024, height: 683 });
    expect(out).toBe(upgraded);
  });
  it("#3 a current measurement is applied", async () => {
    const { applyMeasured } = await import("../../src/core/items");
    const items = [item({ key: "k", url: "https://x.com/a.jpg" })];
    const out = applyMeasured(items, "k", "https://x.com/a.jpg", { url: "https://x.com/a.jpg", width: 10, height: 20 });
    expect(out[0]).toMatchObject({ width: 10, height: 20 });
  });
});
