import { describe, expect, it } from "vitest";
import { pinterest } from "../../src/rules/pinterest";
import type { FoundMedia } from "../../src/shared/types";

const f = (url: string): FoundMedia => ({ url, kind: "image", source: "img" });

describe("pinterest rule", () => {
  it("matches pinterest sites and the image cdn", () => {
    expect(["www.pinterest.com", "pinterest.co.uk", "de.pinterest.com", "i.pinimg.com"].map((h) => pinterest.matches(h))).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(pinterest.matches("example.com")).toBe(false);
  });

  it("rewrites any size to originals, with 736x as fallback", () => {
    expect(pinterest.rewrite(f("https://i.pinimg.com/236x/ab/cd/ef/abcdef0123.jpg"), "https://www.pinterest.com/")).toEqual({
      key: "pin:abcdef0123",
      candidates: ["https://i.pinimg.com/originals/ab/cd/ef/abcdef0123.jpg", "https://i.pinimg.com/736x/ab/cd/ef/abcdef0123.jpg"],
      full: true,
    });
  });

  it("all sizes of one pin share the key", () => {
    const keys = ["236x", "474x", "75x75_RS", "originals"].map(
      (s) => pinterest.rewrite(f(`https://i.pinimg.com/${s}/ab/cd/ef/abcdef0123.jpg`), "")?.key,
    );
    expect(new Set(keys)).toEqual(new Set(["pin:abcdef0123"]));
  });

  it("leaves other urls to the generic rule", () => {
    expect(pinterest.rewrite(f("https://s.pinimg.com/webapp/logo.png"), "")).toBeNull();
  });
});
