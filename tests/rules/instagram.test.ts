import { describe, expect, it, vi } from "vitest";
import { instagram, shortcodeToMediaId } from "../../src/rules/instagram";
import type { FoundMedia } from "../../src/shared/types";
import carousel from "../fixtures/instagram/media-info-carousel.json?raw";
import single from "../fixtures/instagram/media-info-single.json?raw";

const f = (url: string, extra: Partial<FoundMedia> = {}): FoundMedia => ({ url, kind: "image", source: "img", ...extra });
const CDN = "https://scontent-ams2-1.cdninstagram.com/v/t51.29350-15/467_n.jpg?stp=dst-jpg_e35_p640x640&_nc_ht=x";

describe("shortcodeToMediaId", () => {
  it("decodes the base64url alphabet", () => {
    expect(shortcodeToMediaId("B")).toBe("1");
    expect(shortcodeToMediaId("BA")).toBe("64");
    expect(shortcodeToMediaId("_")).toBe("63");
  });
  it("is exact beyond 2^53", () => {
    expect(shortcodeToMediaId("___________")).toBe("73786976294838206463");
  });
  it("uses only the first 11 characters (private-post codes are longer)", () => {
    expect(shortcodeToMediaId("BAAAAAAAAAAxyzxyzxyz")).toBe(shortcodeToMediaId("BAAAAAAAAAA"));
  });
});

describe("instagram rule", () => {
  it("matches instagram and its cdns", () => {
    expect(["www.instagram.com", "scontent-ams2-1.cdninstagram.com", "instagram.fams2-1.fna.fbcdn.net"].every((h) => instagram.matches(h))).toBe(true);
    expect(instagram.matches("example.com")).toBe(false);
  });

  it("all sizes of one picture share a key (the file name)", () => {
    const a = instagram.rewrite(f(CDN), "https://www.instagram.com/someone/");
    const b = instagram.rewrite(f(CDN.replace("_p640x640", "")), "https://www.instagram.com/someone/");
    expect(a?.key).toBe("ig:467_n.jpg");
    expect(b?.key).toBe(a?.key);
  });

  it("a grid thumbnail linking to a post needs a lookup", () => {
    for (const post of ["https://www.instagram.com/p/C0abcDEF123/", "https://www.instagram.com/reel/C0abcDEF123/", "https://www.instagram.com/someone/p/C0abcDEF123/"]) {
      expect(instagram.rewrite(f(CDN, { postUrl: post }), "https://www.instagram.com/someone/")).toEqual({
        key: "ig:467_n.jpg",
        candidates: [CDN],
        full: false,
        postUrl: post,
      });
    }
  });

  it("on a single post page, the picture is full size", () => {
    const r = instagram.rewrite(f(CDN, { width: 1080 }), "https://www.instagram.com/p/C0abcDEF123/");
    expect(r).toMatchObject({ full: true, candidates: [CDN] });
  });

  it("non-cdn urls go to the generic rule", () => {
    expect(instagram.rewrite(f("https://static.cdninstagram.com/rsrc.php/logo.png"), "")).toBeNull();
  });

  it("lookup calls the media info endpoint with the app id header", async () => {
    const fetchText = vi.fn(async () => single);
    await instagram.lookup!("https://www.instagram.com/p/BA/", fetchText);
    expect(fetchText).toHaveBeenCalledWith("https://www.instagram.com/api/v1/media/64/info/", { "X-IG-App-ID": "936619743392459" });
  });

  it("lookup returns every carousel slide, largest first, and videos as video", async () => {
    const media = await instagram.lookup!("https://www.instagram.com/p/C0abcDEF123/", vi.fn(async () => carousel));
    expect(media).toEqual([
      {
        key: "ig:111_n.jpg",
        kind: "image",
        candidates: [
          "https://scontent-ams2-1.cdninstagram.com/v/t51.29350-15/111_n.jpg?stp=dst-jpg_e35&_nc_ht=x",
          "https://scontent-ams2-1.cdninstagram.com/v/t51.29350-15/111_n.jpg?stp=dst-jpg_e35_p640x640&_nc_ht=x",
        ],
        width: 1440,
        height: 1800,
      },
      {
        key: "ig:333.mp4",
        kind: "video",
        candidates: [
          "https://scontent-ams2-1.cdninstagram.com/o1/v/t16/f2/m86/333.mp4?efg=high",
          "https://scontent-ams2-1.cdninstagram.com/o1/v/t16/f2/m86/333.mp4?efg=low",
        ],
        width: 1080,
        height: 1920,
      },
    ]);
  });

  it("lookup of a single image post", async () => {
    const media = await instagram.lookup!("https://www.instagram.com/p/C0abcDEF123/", vi.fn(async () => single));
    expect(media).toHaveLength(1);
    expect(media[0]).toMatchObject({ key: "ig:444_n.jpg", width: 1080, height: 1350 });
  });

  it("lookup rejects a non-post url", async () => {
    await expect(instagram.lookup!("https://www.instagram.com/someone/", vi.fn())).rejects.toThrow();
  });
});

describe("review 2: other posts on a post page (#2)", () => {
  it("on post AAA, a thumbnail linking to post BBB still needs a lookup", () => {
    const r = instagram.rewrite(f(CDN, { postUrl: "https://www.instagram.com/p/BBBBBBBBBBB/" }), "https://www.instagram.com/p/AAAAAAAAAAA/");
    expect(r).toMatchObject({ full: false, postUrl: "https://www.instagram.com/p/BBBBBBBBBBB/" });
  });
  it("on post AAA, its own picture (linking to AAA) is full", () => {
    const r = instagram.rewrite(f(CDN, { postUrl: "https://www.instagram.com/p/AAAAAAAAAAA/" }), "https://www.instagram.com/p/AAAAAAAAAAA/");
    expect(r).toMatchObject({ full: true });
  });
});
