import { describe, expect, it } from "vitest";
import { DEFAULT_FILTERS, initialSelection, passes, visibleItems, type Filters } from "../../src/core/filters";
import { item } from "./helpers";

const f = (over: Partial<Filters> = {}): Filters => ({ ...DEFAULT_FILTERS, ...over });

describe("filters", () => {
  it("defaults: all kinds, min size 200, all resolutions", () => {
    expect([...DEFAULT_FILTERS.kinds].sort()).toEqual(["audio", "image", "video"]);
    expect(DEFAULT_FILTERS.minSize).toBe(200);
    expect(DEFAULT_FILTERS.resolution).toBe("all");
  });

  it("min size uses the longer side; unknown size passes; audio never size-filtered", () => {
    expect(passes(item({ width: 150, height: 150 }), f())).toBe(false);
    expect(passes(item({ width: 1000, height: 50 }), f())).toBe(true);
    expect(passes(item({}), f())).toBe(true);
    expect(passes(item({ kind: "audio" }), f({ minSize: 800 }))).toBe(true);
  });

  it("tiny tracking pixel is hidden at default", () => {
    expect(passes(item({ width: 1, height: 1 }), DEFAULT_FILTERS)).toBe(false);
  });

  it("kind filter", () => {
    expect(passes(item({ kind: "video" }), f({ kinds: new Set(["image"]) }))).toBe(false);
  });

  it("resolution filter: full shows full only; thumb shows thumb and failed", () => {
    const full = item({ status: "full" });
    const thumb = item({ status: "thumb" });
    const failed = item({ status: "failed" });
    expect([full, thumb, failed].map((i) => passes(i, f({ resolution: "full" })))).toEqual([true, false, false]);
    expect([full, thumb, failed].map((i) => passes(i, f({ resolution: "thumb" })))).toEqual([false, true, true]);
  });

  it("visibleItems keeps order", () => {
    const items = [item({ key: "a" }), item({ key: "b", width: 10, height: 10 }), item({ key: "c" })];
    expect(visibleItems(items, DEFAULT_FILTERS).map((i) => i.key)).toEqual(["a", "c"]);
  });

  it("initial selection ticks full items that pass filters only", () => {
    const items = [item({ key: "a" }), item({ key: "b", status: "thumb" }), item({ key: "c", width: 5, height: 5 })];
    expect([...initialSelection(items, DEFAULT_FILTERS)]).toEqual(["a"]);
  });
});
