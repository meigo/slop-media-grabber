import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { artstation } from "../../src/rules/artstation";
import type { FoundMedia } from "../../src/shared/types";

const f = (url: string, extra: Partial<FoundMedia> = {}): FoundMedia => ({ url, kind: "image", source: "img", ...extra });
const fixture = readFileSync(join(import.meta.dirname, "../fixtures/artstation/project.json"), "utf8");

describe("artstation rule", () => {
  it("matches artstation hosts", () => {
    expect(artstation.matches("www.artstation.com")).toBe(true);
    expect(artstation.matches("cdna.artstation.com")).toBe(true);
    expect(artstation.matches("someone.artstation.com")).toBe(true);
    expect(artstation.matches("artstation.com.evil.net")).toBe(false);
  });

  it("project images: any size → 4k then large", () => {
    const r = artstation.rewrite(f("https://cdna.artstation.com/p/assets/images/images/012/345/678/smaller_square/x.jpg?123"), "");
    expect(r).toEqual({
      key: "as:012/345/678",
      candidates: [
        "https://cdna.artstation.com/p/assets/images/images/012/345/678/4k/x.jpg?123",
        "https://cdna.artstation.com/p/assets/images/images/012/345/678/large/x.jpg?123",
      ],
      full: true,
    });
  });

  it("a cover linking to its project is a thumbnail with a postUrl", () => {
    const r = artstation.rewrite(
      f("https://cdnb.artstation.com/p/assets/covers/images/012/345/670/smaller_square/x.jpg?1", {
        postUrl: "https://www.artstation.com/artwork/AbCd12",
      }),
      "https://www.artstation.com/someone",
    );
    expect(r).toMatchObject({ key: "as-cover:012/345/670", full: false, postUrl: "https://www.artstation.com/artwork/AbCd12" });
    expect(r?.candidates[0]).toBe("https://cdnb.artstation.com/p/assets/covers/images/012/345/670/large/x.jpg?1");
  });

  it("a cover without a project link stays a full image at large", () => {
    const r = artstation.rewrite(f("https://cdnb.artstation.com/p/assets/covers/images/012/345/670/small/x.jpg"), "");
    expect(r).toMatchObject({ full: true });
  });

  it("other artstation urls go to the generic rule", () => {
    expect(artstation.rewrite(f("https://cdna.artstation.com/static/logo.svg"), "")).toBeNull();
  });

  it("lookup fetches the project json and returns every image asset", async () => {
    const fetchText = vi.fn(async () => fixture);
    const media = await artstation.lookup!("https://www.artstation.com/artwork/AbCd12", fetchText);
    expect(fetchText).toHaveBeenCalledWith("https://www.artstation.com/projects/AbCd12.json");
    expect(media).toEqual([
      {
        key: "as:012/345/678",
        kind: "image",
        candidates: [
          "https://cdna.artstation.com/p/assets/images/images/012/345/678/4k/example-1.jpg?1700000000",
          "https://cdna.artstation.com/p/assets/images/images/012/345/678/large/example-1.jpg?1700000000",
        ],
        width: 1920,
        height: 1080,
      },
      {
        key: "as:012/345/679",
        kind: "image",
        candidates: [
          "https://cdnb.artstation.com/p/assets/images/images/012/345/679/4k/example-2.png?1700000001",
          "https://cdnb.artstation.com/p/assets/images/images/012/345/679/large/example-2.png?1700000001",
        ],
        width: 1600,
        height: 2000,
      },
    ]);
  });

  it("lookup rejects a non-project url", async () => {
    await expect(artstation.lookup!("https://www.artstation.com/someone", vi.fn())).rejects.toThrow();
  });
});
