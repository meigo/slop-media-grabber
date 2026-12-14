import { describe, expect, it } from "vitest";
import { samePage } from "../../src/core/page";

describe("samePage", () => {
  it("hash, trailing slash, tracking and paging params don't make another page", () => {
    expect(samePage("https://x.com/a/b?q=1#top", "https://x.com/a/b?q=1&page=2&utm_source=n&fbclid=z")).toBe(true);
    expect(samePage("https://x.com/a/b/", "https://x.com/a/b")).toBe(true);
  });
  it("#6 a different query is another page (search terms, thread ids)", () => {
    expect(samePage("https://x.com/search/pins/?q=cats", "https://x.com/search/pins/?q=dogs")).toBe(false);
    expect(samePage("https://f.com/viewtopic.php?t=123", "https://f.com/viewtopic.php?t=456")).toBe(false);
  });
  it("another path or origin is not", () => {
    expect(samePage("https://x.com/a", "https://x.com/c")).toBe(false);
    expect(samePage("https://x.com/a", "https://y.com/a")).toBe(false);
  });
});
