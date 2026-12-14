import { describe, expect, it } from "vitest";
import { genericKey, genericRewrite } from "../../src/rules/generic";
import type { FoundMedia } from "../../src/shared/types";

const f = (url: string, extra: Partial<FoundMedia> = {}): FoundMedia => ({ url, kind: "image", source: "img", ...extra });

describe("generic rule", () => {
  it("key strips size suffix and size query params", () => {
    expect(genericKey("https://x.com/a-300x200.jpg")).toBe("x.com/a.jpg");
    expect(genericKey("https://x.com/a.jpg?w=300&h=200")).toBe("x.com/a.jpg");
    expect(genericKey("https://x.com/a.jpg?width=1&quality=80&id=5")).toBe("x.com/a.jpg?id=5");
  });

  it("rewrite of a plain image is full with itself as the candidate", () => {
    const r = genericRewrite(f("https://x.com/a-300x200.jpg"));
    expect(r).toEqual({ key: "x.com/a.jpg", candidates: ["https://x.com/a-300x200.jpg"], full: true });
  });

  it("link to a larger image file becomes the first candidate and the key", () => {
    const r = genericRewrite(f("https://x.com/small.png", { postUrl: "https://x.com/big.png" }));
    expect(r.candidates).toEqual(["https://x.com/big.png", "https://x.com/small.png"]);
    expect(r.key).toBe("x.com/big.png");
  });

  it("link to a page is not a candidate", () => {
    const r = genericRewrite(f("https://x.com/small.png", { postUrl: "https://x.com/post/1" }));
    expect(r.candidates).toEqual(["https://x.com/small.png"]);
  });

  it("inline svg keys on its content", () => {
    const url = "data:image/svg+xml;charset=utf-8,%3Csvg%3E%3C%2Fsvg%3E";
    expect(genericRewrite(f(url, { source: "svg" })).key).toBe(url);
  });
});
