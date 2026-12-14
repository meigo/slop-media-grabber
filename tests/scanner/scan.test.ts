import { beforeEach, describe, expect, it } from "vitest";
import { scanDocument } from "../../src/scanner/scan";

const BASE = "https://example.com/gallery/page.html";

/** happy-dom lays nothing out: give an element a rendered size. */
function sized(el: Element, width: number, height: number) {
  el.getBoundingClientRect = () => ({ width, height, top: 0, left: 0, right: width, bottom: height, x: 0, y: 0, toJSON() {} }) as DOMRect;
}

function scan(html: string) {
  document.head.innerHTML = "";
  document.body.innerHTML = html;
  return scanDocument(document, window);
}

beforeEach(() => {
  // happy-dom: give the document a real base URL for relative resolution.
  (window as unknown as { happyDOM: { setURL(url: string): void } }).happyDOM.setURL(BASE);
});

describe("scanDocument", () => {
  it("img with srcset yields one find per candidate", () => {
    const found = scan(`<img src="a.jpg" srcset="a-300.jpg 300w, a-1200.jpg 1200w">`);
    const urls = found.map((f) => f.url);
    expect(urls).toContain("https://example.com/gallery/a.jpg");
    const big = found.find((f) => f.url.endsWith("a-1200.jpg"));
    expect(big).toMatchObject({ width: 1200, source: "srcset", kind: "image" });
  });

  it("picture sources are collected", () => {
    const found = scan(`<picture><source srcset="p.webp 800w"><img src="p.jpg"></picture>`);
    expect(found.find((f) => f.url.endsWith("p.webp"))).toMatchObject({ source: "picture", width: 800 });
    expect(found.some((f) => f.url.endsWith("p.jpg"))).toBe(true);
  });

  it("css background-image url is collected", () => {
    document.body.innerHTML = `<div style="background-image:url('bg.jpg')"></div>`;
    sized(document.querySelector("div")!, 300, 200);
    const found = scanDocument(document, window);
    expect(found.find((f) => f.url.endsWith("bg.jpg"))).toMatchObject({ source: "css", kind: "image" });
  });

  it("video with direct src and source children, poster as image", () => {
    const found = scan(`<video src="v.mp4" poster="poster.jpg"></video><video><source src="w.webm"></video>`);
    expect(found.find((f) => f.url.endsWith("v.mp4"))).toMatchObject({ kind: "video", source: "video" });
    expect(found.find((f) => f.url.endsWith("w.webm"))).toMatchObject({ kind: "video" });
    expect(found.find((f) => f.url.endsWith("poster.jpg"))).toMatchObject({ kind: "image" });
  });

  it("audio with direct src", () => {
    const found = scan(`<audio src="s.mp3"></audio>`);
    expect(found.find((f) => f.url.endsWith("s.mp3"))).toMatchObject({ kind: "audio", source: "audio" });
  });

  it("blob and streaming urls are excluded", () => {
    const found = scan(
      `<video src="blob:https://example.com/1"></video><video><source src="s.m3u8"></video><video><source src="s.mpd?x=1"></video>`,
    );
    expect(found).toEqual([]);
  });

  it("inline svg becomes a data url", () => {
    const found = scan(`<svg width="40" height="40"><circle r="5"/></svg>`);
    expect(found).toHaveLength(1);
    expect(found[0].url.startsWith("data:image/svg+xml")).toBe(true);
    expect(found[0]).toMatchObject({ source: "svg", kind: "image", width: 40, height: 40 });
  });

  it("non-svg data urls are excluded", () => {
    const found = scan(`<img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">`);
    expect(found).toEqual([]);
  });

  it("og:image meta and link to image file", () => {
    document.head.innerHTML = "";
    document.body.innerHTML = `<a href="/big.png"><img src="/small.png"></a><a href="/page"><img src="/x.jpg"></a>`;
    const meta = document.createElement("meta");
    meta.setAttribute("property", "og:image");
    meta.setAttribute("content", "/og.jpg");
    document.head.appendChild(meta);
    const found = scanDocument(document, window);
    expect(found.find((f) => f.url === "https://example.com/og.jpg")).toMatchObject({ source: "meta" });
    expect(found.find((f) => f.url === "https://example.com/big.png")).toMatchObject({ source: "link" });
    expect(found.find((f) => f.url === "https://example.com/small.png")?.postUrl).toBe("https://example.com/big.png");
    // Links to non-media pages are not finds, but still recorded as postUrl.
    expect(found.some((f) => f.url === "https://example.com/page")).toBe(false);
    expect(found.find((f) => f.url === "https://example.com/x.jpg")?.postUrl).toBe("https://example.com/page");
  });

  it("relative urls resolve against the page", () => {
    const found = scan(`<img src="../img/r.jpg">`);
    expect(found[0].url).toBe("https://example.com/img/r.jpg");
  });

  it("does not report the same url twice from the same source", () => {
    const found = scan(`<img src="a.jpg"><img src="a.jpg">`);
    expect(found.filter((f) => f.url.endsWith("a.jpg"))).toHaveLength(1);
  });
});

describe("parseSrcset", async () => {
  const { parseSrcset } = await import("../../src/scanner/scan");
  it("keeps commas inside urls", () => {
    expect(parseSrcset("https://c.com/w_300,h_200/a.jpg 300w, https://c.com/w_900,h_600/a.jpg 900w")).toEqual([
      { url: "https://c.com/w_300,h_200/a.jpg", width: 300 },
      { url: "https://c.com/w_900,h_600/a.jpg", width: 900 },
    ]);
  });
  it("handles x descriptors and bare urls", () => {
    expect(parseSrcset("a.jpg, b.jpg 2x")).toEqual([{ url: "a.jpg" }, { url: "b.jpg" }]);
  });
});

describe("groups", () => {
  it("finds from one img share a group; other elements get another", () => {
    const found = scan(`<img src="a.jpg" srcset="a-300.jpg 300w, a-1200.jpg 1200w"><img src="b.jpg">`);
    const g = (end: string) => found.find((f) => f.url.endsWith(end))?.group;
    expect(g("a.jpg")).toBeDefined();
    expect(g("a-300.jpg")).toBe(g("a.jpg"));
    expect(g("a-1200.jpg")).toBe(g("a.jpg"));
    expect(g("b.jpg")).not.toBe(g("a.jpg"));
  });
  it("picture sources share the group of their img", () => {
    const found = scan(`<picture><source srcset="p.webp 800w"><img src="p.jpg"></picture>`);
    expect(found[0].group).toBeDefined();
    expect(found[0].group).toBe(found[1].group);
  });
});

describe("review fixes", () => {
  it("og:image that is also in an img srcset joins the img's group", () => {
    document.head.innerHTML = `<meta property="og:image" content="https://cdn.x.com/img.jpg?format=1500w">`;
    document.body.innerHTML = `<img src="https://cdn.x.com/img.jpg?format=300w" srcset="https://cdn.x.com/img.jpg?format=300w 300w, https://cdn.x.com/img.jpg?format=1500w 1500w">`;
    const found = scanDocument(document, window);
    const g = (q: string) => found.find((f) => f.url.endsWith(q))?.group;
    expect(g("1500w")).toBeDefined();
    expect(g("1500w")).toBe(g("300w"));
    expect(found.find((f) => f.url.endsWith("1500w"))?.width).toBe(1500);
  });
});

describe("inline svg icons", () => {
  it("an svg with no size (not drawn) is skipped", () => {
    expect(scan(`<svg viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>`)).toEqual([]);
  });
  it("an svg that only references a sprite is skipped", () => {
    expect(scan(`<svg width="300" height="300"><use href="#icon-heart"></use></svg>`)).toEqual([]);
  });
  it("a sized icon keeps its size so the min-size filter can hide it", () => {
    const [icon] = scan(`<svg width="20" height="20" viewBox="0 0 24 24"><path d="M0 0h24v24z"/></svg>`);
    expect(icon).toMatchObject({ width: 20, height: 20 });
  });
});

describe("pinterest regression", () => {
  it("a 0×0 svg holding ad label text is skipped", () => {
    expect(
      scan(
        `<svg aria-hidden="true" height="0" width="0" style="position: absolute;" xmlns="http://www.w3.org/2000/svg"><text id="jhgfy8ju">Temu_Estonia</text><text id="suaja66h" style="fill: var(--sema-color-text-subtle);"></text></svg>`,
      ),
    ).toEqual([]);
  });
});

describe("css sprites", () => {
  it("a background on a small element (an icon drawn from a sprite sheet) is skipped", () => {
    document.body.innerHTML = `<i style="background-image:url('sprite.png')"></i><div style="background-image:url('hero.jpg')"></div>`;
    sized(document.querySelector("i")!, 16, 16);
    sized(document.querySelector("div")!, 1200, 400);
    const urls = scanDocument(document, window).map((f) => f.url);
    expect(urls).toEqual(["https://example.com/gallery/hero.jpg"]);
  });
  it("a background on an element that isn't drawn is skipped", () => {
    expect(scan(`<span style="background-image:url('hidden.png')"></span>`)).toEqual([]);
  });
});

describe("vectorstock regression", () => {
  it("an svg that only references an external sprite file is skipped", () => {
    document.body.innerHTML = `<svg aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg"><use href="/cache/738/global.svg#vs-search"></use></svg>`;
    sized(document.querySelector("svg")!, 300, 300);
    expect(scanDocument(document, window)).toEqual([]);
  });
  it("an svg with real shapes plus a <use> is kept", () => {
    document.body.innerHTML = `<svg width="300" height="300"><path d="M0 0h10v10z"/><use href="#x"></use></svg>`;
    expect(scanDocument(document, window)).toHaveLength(1);
  });
});

describe("review 2: lazy-load placeholders (#1)", () => {
  it("an img whose src is an SVG data url (a lazy-load placeholder) is not offered", () => {
    const ph = `data:image/svg+xml,%3Csvg%20xmlns='http://www.w3.org/2000/svg'%20width='1200'%20height='800'%3E%3C/svg%3E`;
    expect(scan(`<img src="${ph}" data-lazy-src="real.jpg">`).map((f) => f.url)).toEqual([]);
    expect(scan(`<img srcset="${ph} 1200w">`)).toEqual([]);
  });
});
