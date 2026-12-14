import { describe, expect, it } from "vitest";
import { fileNameFor, sanitizeFolderName, uniqueName } from "../../src/core/filenames";
import { item } from "./helpers";

describe("sanitizeFolderName", () => {
  it("replaces illegal characters", () => {
    expect(sanitizeFolderName('A/B: C*?', "fb")).toBe("A-B- C");
  });
  it("truncates long titles to 100 code points", () => {
    expect([...sanitizeFolderName("x".repeat(300), "fb")].length).toBeLessThanOrEqual(100);
    expect(sanitizeFolderName("🎨".repeat(120), "fb")).toBe("🎨".repeat(100));
  });
  it("falls back when empty or only dots", () => {
    expect(sanitizeFolderName("", "fb")).toBe("fb");
    expect(sanitizeFolderName("...", "fb")).toBe("fb");
    expect(sanitizeFolderName("  \n ", "fb")).toBe("fb");
  });
  it("keeps emoji, trims spaces and dots, collapses whitespace", () => {
    expect(sanitizeFolderName("  .Art  🎨\tref.  ", "fb")).toBe("Art 🎨 ref");
  });
  it("removes control characters", () => {
    expect(sanitizeFolderName("a\u0000b\u001fc", "fb")).toBe("a-b-c");
  });
});

describe("fileNameFor", () => {
  it("uses the url's file name without query", () => {
    expect(fileNameFor(item({ url: "https://x/a/photo.jpg?x=1" }), 1)).toBe("photo.jpg");
  });
  it("decodes percent-encoding and sanitises the name", () => {
    expect(fileNameFor(item({ url: "https://x/a/my%20pic%3A1.png" }), 1)).toBe("my pic-1.png");
  });
  it("adds the extension from content-type when the url has none", () => {
    expect(fileNameFor(item({ url: "https://x/a/photo" }), 1, "image/webp")).toBe("photo.webp");
  });
  it("replaces a wrong extension with the content-type's", () => {
    expect(fileNameFor(item({ url: "https://x/a/photo.php" }), 1, "image/png")).toBe("photo.png");
  });
  it("generates <site>-NNN when the url has no usable name", () => {
    expect(fileNameFor(item({ url: "https://x/", site: "flickr" }), 7, "image/jpeg")).toBe("flickr-007.jpg");
  });
  it("inline svg gets <site>-NNN.svg", () => {
    expect(fileNameFor(item({ url: "data:image/svg+xml;charset=utf-8,%3Csvg%3E", site: "x.com" }), 7)).toBe("x.com-007.svg");
  });
  it("defaults to the kind's usual extension with no content-type", () => {
    expect(fileNameFor(item({ url: "https://x/v", kind: "video" }), 2)).toBe("v.mp4");
  });
});

describe("uniqueName", () => {
  it("adds (2), (3) and records taken names", () => {
    const taken = new Set<string>();
    expect(uniqueName("a.jpg", taken)).toBe("a.jpg");
    expect(uniqueName("a.jpg", taken)).toBe("a (2).jpg");
    expect(uniqueName("a.jpg", taken)).toBe("a (3).jpg");
  });
  it("compares case-insensitively", () => {
    const taken = new Set<string>();
    uniqueName("A.JPG", taken);
    expect(uniqueName("a.jpg", taken)).toBe("a (2).jpg");
  });
  it("works for names without extension", () => {
    const taken = new Set<string>();
    uniqueName("Ref", taken);
    expect(uniqueName("Ref", taken)).toBe("Ref (2)");
  });
});

describe("review fixes", () => {
  it("the fallback folder name is sanitised too", () => {
    expect(sanitizeFolderName("", "localhost:5173")).toBe("localhost-5173");
    expect(sanitizeFolderName("", "")).toBe("Media");
  });
  it("displayName never throws on malformed percent-encoding", async () => {
    const { displayName } = await import("../../src/core/filenames");
    expect(displayName("https://x.com/caf%E9.jpg")).toBe("caf%E9.jpg");
    expect(displayName("https://x.com/100%.jpg")).toBe("100%.jpg");
    expect(displayName("https://x.com/a%20b.jpg?x=1")).toBe("a b.jpg");
    expect(displayName("data:image/svg+xml,%3Csvg%3E")).toBe("inline SVG");
  });
});

describe("fileType", async () => {
  const { fileType } = await import("../../src/core/filenames");
  it("is the url's extension, upper-cased, jpeg as JPG", () => {
    expect(fileType(item({ url: "https://x.com/a.png?x=1" }))).toBe("PNG");
    expect(fileType(item({ url: "https://x.com/a.jpeg" }))).toBe("JPG");
    expect(fileType(item({ url: "https://x.com/v.mp4", kind: "video" }))).toBe("MP4");
  });
  it("inline svg is SVG", () => {
    expect(fileType(item({ url: "data:image/svg+xml;charset=utf-8,%3Csvg%3E" }))).toBe("SVG");
  });
  it("falls back to the kind when the url has no media extension", () => {
    expect(fileType(item({ url: "https://x.com/img/123" }))).toBe("IMAGE");
    expect(fileType(item({ url: "https://x.com/watch.php", kind: "video" }))).toBe("VIDEO");
  });
  it("reads format= hints some CDNs use", () => {
    expect(fileType(item({ url: "https://pbs.example.com/media/abc?format=webp&name=large" }))).toBe("WEBP");
  });
});
