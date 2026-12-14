import { describe, expect, it } from "vitest";
import { samePage } from "../../src/core/page";

describe("samePage", () => {
  it("same origin and path is the same page, whatever the hash or query", () => {
    expect(samePage("https://x.com/a/b?q=1#top", "https://x.com/a/b?page=2")).toBe(true);
    expect(samePage("https://x.com/a/b/", "https://x.com/a/b")).toBe(true);
  });
  it("another path or origin is not", () => {
    expect(samePage("https://x.com/a", "https://x.com/c")).toBe(false);
    expect(samePage("https://x.com/a", "https://y.com/a")).toBe(false);
  });
});
