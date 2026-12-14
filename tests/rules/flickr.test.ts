import { describe, expect, it, vi } from "vitest";
import { flickr } from "../../src/rules/flickr";
import type { FoundMedia } from "../../src/shared/types";
import page from "../fixtures/flickr/photo-page.html?raw";

const f = (url: string, extra: Partial<FoundMedia> = {}): FoundMedia => ({ url, kind: "image", source: "img", ...extra });
const PHOTO_PAGE = "https://www.flickr.com/photos/bosquepjs/55705779546/";

describe("flickr rule", () => {
  it("matches flickr hosts", () => {
    expect(["www.flickr.com", "flickr.com", "live.staticflickr.com", "farm4.staticflickr.com"].every((h) => flickr.matches(h))).toBe(true);
    expect(flickr.matches("notflickr.com")).toBe(false);
  });

  it("a small size becomes _b (same secret) and needs a lookup of its photo page", () => {
    const r = flickr.rewrite(f("https://live.staticflickr.com/65535/55705779546_e019b64a02_m.jpg", { postUrl: PHOTO_PAGE }), "https://www.flickr.com/explore");
    expect(r).toEqual({
      key: "flickr:55705779546",
      candidates: [
        "https://live.staticflickr.com/65535/55705779546_e019b64a02_b.jpg",
        "https://live.staticflickr.com/65535/55705779546_e019b64a02_m.jpg",
      ],
      full: false,
      postUrl: PHOTO_PAGE,
    });
  });

  it("the size-less url (500px) is handled too", () => {
    const r = flickr.rewrite(f("https://live.staticflickr.com/65535/55705779546_e019b64a02.jpg", { postUrl: PHOTO_PAGE }), "");
    expect(r?.candidates).toEqual([
      "https://live.staticflickr.com/65535/55705779546_e019b64a02_b.jpg",
      "https://live.staticflickr.com/65535/55705779546_e019b64a02.jpg",
    ]);
  });

  it("on the photo's own page, the page is the post", () => {
    const r = flickr.rewrite(f("https://live.staticflickr.com/65535/55705779546_e019b64a02_b.jpg"), PHOTO_PAGE);
    expect(r).toMatchObject({ full: false, postUrl: PHOTO_PAGE });
  });

  it("without a photo page it stays a full _b image", () => {
    const r = flickr.rewrite(f("https://live.staticflickr.com/65535/55705779546_e019b64a02_n.jpg"), "https://example.com/");
    expect(r).toMatchObject({ full: true, key: "flickr:55705779546" });
  });

  it("large sizes (own secret) are already full", () => {
    const url = "https://live.staticflickr.com/65535/55705779546_96027c5df2_k.jpg";
    expect(flickr.rewrite(f(url, { postUrl: PHOTO_PAGE }), "")).toEqual({ key: "flickr:55705779546", candidates: [url], full: true });
  });

  it("other urls go to the generic rule", () => {
    expect(flickr.rewrite(f("https://combo.staticflickr.com/pw/images/logo.png"), "")).toBeNull();
  });

  it("lookup returns the largest size from the photo page, then the next ones as fallbacks", async () => {
    const fetchText = vi.fn(async () => page);
    const [media, ...rest] = await flickr.lookup!(PHOTO_PAGE, fetchText);
    expect(fetchText).toHaveBeenCalledWith(PHOTO_PAGE);
    expect(rest).toEqual([]);
    expect(media.key).toBe("flickr:55705779546");
    expect(media.kind).toBe("image");
    expect(media.width).toBe(7592);
    expect(media.height).toBe(4271);
    expect(media.candidates[0]).toMatch(/^https:\/\/live\.staticflickr\.com\/65535\/55705779546_[0-9a-f]+_o\.jpg$/);
    expect(media.candidates[1]).toMatch(/_3k\.jpg$/);
    expect(media.candidates).toHaveLength(3);
  });

  it("lookup fails clearly when the page has no sizes for that photo", async () => {
    await expect(flickr.lookup!(PHOTO_PAGE, async () => "<html></html>")).rejects.toThrow("no sizes");
  });
});
