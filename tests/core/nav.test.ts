import { describe, expect, it } from "vitest";
import { neighbour } from "../../src/core/nav";

describe("neighbour", () => {
  const keys = ["a", "b", "c"];
  it("moves forward and back", () => {
    expect(neighbour(keys, "b", 1)).toBe("c");
    expect(neighbour(keys, "b", -1)).toBe("a");
  });
  it("stops at the ends (no wrap)", () => {
    expect(neighbour(keys, "c", 1)).toBe("c");
    expect(neighbour(keys, "a", -1)).toBe("a");
  });
  it("a key no longer in the list (filtered out, or replaced by a lookup) goes to the item at its old index", () => {
    expect(neighbour(keys, "gone", 0, 1)).toBe("b");
    expect(neighbour(keys, "gone", 0, 9)).toBe("c");
    // The item that slid into the gone one's place is its "next"; "previous" is the one before that place.
    expect(neighbour(keys, "gone", 1, 1)).toBe("b");
    expect(neighbour(keys, "gone", -1, 1)).toBe("a");
  });
  it("empty list gives null", () => {
    expect(neighbour([], "a", 1)).toBeNull();
  });
});
