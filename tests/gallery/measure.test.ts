import { describe, expect, it, vi } from "vitest";
import { measureWith } from "../../src/gallery/measure";
import { item } from "../core/helpers";

const sizes: Record<string, [number, number] | null> = {
  "o.jpg": [1024, 763], // Flickr serves a 1024 px file at the "original" URL when originals are off
  "h.jpg": [1600, 1192],
  "b.jpg": [1024, 763],
  "broken.jpg": null,
};
const load = vi.fn(async (url: string) => {
  const s = sizes[url.split("/").pop()!];
  return s ? { url, width: s[0], height: s[1] } : null;
});

describe("measureWith", () => {
  it("takes the first candidate when it is as big as expected", async () => {
    load.mockClear();
    const r = await measureWith(item({ candidates: ["https://x/h.jpg", "https://x/b.jpg"], width: 1600, height: 1192 }), load);
    expect(r).toEqual({ url: "https://x/h.jpg", width: 1600, height: 1192 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("when a candidate is smaller than listed, tries the others and keeps the largest", async () => {
    const r = await measureWith(
      item({ candidates: ["https://x/o.jpg", "https://x/h.jpg", "https://x/b.jpg"], width: 1600, height: 1192 }),
      load,
    );
    expect(r).toEqual({ url: "https://x/h.jpg", width: 1600, height: 1192 });
  });

  it("skips candidates that don't load", async () => {
    const r = await measureWith(item({ candidates: ["https://x/broken.jpg", "https://x/b.jpg"] }), load);
    expect(r).toEqual({ url: "https://x/b.jpg", width: 1024, height: 763 });
  });

  it("with no expected size, the first that loads wins", async () => {
    load.mockClear();
    const r = await measureWith(item({ candidates: ["https://x/o.jpg", "https://x/h.jpg"] }), load);
    expect(r?.url).toBe("https://x/o.jpg");
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("null when nothing loads", async () => {
    expect(await measureWith(item({ candidates: ["https://x/broken.jpg"] }), load)).toBeNull();
  });
});
