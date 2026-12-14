import { describe, expect, it, vi } from "vitest";
import { createUniqueDir } from "../../src/save/fsTarget";
import { saveToDownloads, saveToFolder, type SaveProgress } from "../../src/save/saver";
import { item } from "../core/helpers";
import { asHandle, FakeDir, FakeFile } from "./fakeFs";

const okFetch = (type = "image/jpeg") =>
  vi.fn(async (url: string | URL | Request) => new Response(new Blob([String(url)], { type }), { headers: { "content-type": type } }));

describe("createUniqueDir", () => {
  it("adds (2), (3) when the folder exists", async () => {
    const root = new FakeDir("root");
    await root.getDirectoryHandle("Ref", { create: true });
    await root.getDirectoryHandle("Ref (2)", { create: true });
    const dir = await createUniqueDir(asHandle(root), "Ref");
    expect(dir.name).toBe("Ref (3)");
    expect(root.dirs()).toEqual(["Ref", "Ref (2)", "Ref (3)"]);
  });
  it("creates the folder when it does not exist", async () => {
    const root = new FakeDir("root");
    expect((await createUniqueDir(asHandle(root), "New")).name).toBe("New");
  });
});

describe("saveToFolder", () => {
  it("writes every item with unique names and the fetched bytes", async () => {
    const root = new FakeDir("root");
    const items = [item({ key: "1", url: "https://x.com/1/a.jpg" }), item({ key: "2", url: "https://x.com/2/a.jpg" })];
    const result = await saveToFolder(items, asHandle(root), "Ref", okFetch(), () => {});
    const dir = (await root.getDirectoryHandle("Ref")) as FakeDir;
    expect(dir.files()).toEqual(["a.jpg", "a (2).jpg"]);
    expect(await ((dir.children.get("a (2).jpg") as FakeFile).data as Blob).text()).toBe("https://x.com/2/a.jpg");
    expect(result).toMatchObject({ done: 2, total: 2, failed: [], folderName: "Ref" });
  });

  it("one failing fetch does not stop the rest", async () => {
    const root = new FakeDir("root");
    const fetchFn = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/2") ? new Response("no", { status: 403 }) : new Response(new Blob(["ok"]), { headers: { "content-type": "image/png" } }),
    );
    const items = [1, 2, 3].map((n) => item({ key: `k${n}`, url: `https://x.com/${n}/p${n}.png` }));
    const progress: SaveProgress[] = [];
    const result = await saveToFolder(items, asHandle(root), "Ref", fetchFn, (p) => progress.push(structuredClone(p)));
    expect(root.dirs()).toEqual(["Ref"]);
    expect(((await root.getDirectoryHandle("Ref")) as FakeDir).files().sort()).toEqual(["p1.png", "p3.png"]);
    expect(result.failed).toEqual([{ key: "k2", error: "HTTP 403" }]);
    expect(result.done).toBe(3);
    expect(progress.at(-1)?.done).toBe(3);
  });

  it("a thrown network error is reported with its message", async () => {
    const root = new FakeDir("root");
    const fetchFn = vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    });
    const result = await saveToFolder([item({ key: "a" })], asHandle(root), "Ref", fetchFn, () => {});
    expect(result.failed).toEqual([{ key: "a", error: "Failed to fetch" }]);
  });

  it("retrying with an existing dir reuses it and does not overwrite earlier files", async () => {
    const root = new FakeDir("root");
    await saveToFolder([item({ key: "a", url: "https://x.com/a.jpg" })], asHandle(root), "Ref", okFetch(), () => {});
    const dir = await root.getDirectoryHandle("Ref");
    const result = await saveToFolder([item({ key: "b", url: "https://x.com/b/a.jpg" })], asHandle(root), "Ref", okFetch(), () => {}, {
      dir: asHandle(dir),
    });
    expect(root.dirs()).toEqual(["Ref"]);
    expect(dir.files()).toEqual(["a.jpg", "a (2).jpg"]);
    expect(result.folderName).toBe("Ref");
  });

  it("a second grab of the same page gets a new folder", async () => {
    const root = new FakeDir("root");
    await saveToFolder([item()], asHandle(root), "Ref", okFetch(), () => {});
    const result = await saveToFolder([item()], asHandle(root), "Ref", okFetch(), () => {});
    expect(result.folderName).toBe("Ref (2)");
  });

  it("extension comes from content-type when url has none", async () => {
    const root = new FakeDir("root");
    await saveToFolder([item({ url: "https://x.com/img/123" })], asHandle(root), "Ref", okFetch("image/png"), () => {});
    expect(((await root.getDirectoryHandle("Ref")) as FakeDir).files()).toEqual(["123.png"]);
  });

  it("never runs more than `concurrency` fetches at once", async () => {
    const root = new FakeDir("root");
    let running = 0;
    let peak = 0;
    const fetchFn = vi.fn(async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((r) => setTimeout(r, 5));
      running--;
      return new Response(new Blob(["x"]));
    });
    const items = Array.from({ length: 10 }, (_, n) => item({ key: `k${n}`, url: `https://x.com/${n}.jpg` }));
    await saveToFolder(items, asHandle(root), "Ref", fetchFn, () => {}, { concurrency: 3 });
    expect(peak).toBe(3);
  });
});

describe("saveToDownloads", () => {
  it("uses the Slop Refs path and uniquify, and never asks where to save (even with Chrome's ask-each-time setting on)", async () => {
    const calls: chrome.downloads.DownloadOptions[] = [];
    const download = vi.fn(async (o: chrome.downloads.DownloadOptions) => {
      calls.push(o);
      return 1;
    });
    const items = [item({ key: "1", url: "https://x.com/1/a.jpg" }), item({ key: "2", url: "https://x.com/2/a.jpg" })];
    const result = await saveToDownloads(items, "Ref", download as unknown as typeof chrome.downloads.download, () => {});
    expect(calls).toEqual([
      { url: "https://x.com/1/a.jpg", filename: "Slop Refs/Ref/a.jpg", conflictAction: "uniquify", saveAs: false },
      { url: "https://x.com/2/a.jpg", filename: "Slop Refs/Ref/a (2).jpg", conflictAction: "uniquify", saveAs: false },
    ]);
    expect(result).toMatchObject({ done: 2, failed: [] });
  });

  it("a rejected download is listed as failed", async () => {
    const download = vi.fn(async () => {
      throw new Error("Invalid URL");
    });
    const result = await saveToDownloads([item({ key: "z" })], "Ref", download as unknown as typeof chrome.downloads.download, () => {});
    expect(result.failed).toEqual([{ key: "z", error: "Invalid URL" }]);
  });
});

describe("review fixes", () => {
  it("falls back to the next candidate when the chosen url fails", async () => {
    const root = new FakeDir("root");
    const fetchFn = vi.fn(async (url: string | URL | Request) =>
      String(url).includes("/4k/") ? new Response("no", { status: 404 }) : new Response(new Blob(["ok"]), { headers: { "content-type": "image/jpeg" } }),
    );
    const it4k = item({ url: "https://x.com/4k/a.jpg", candidates: ["https://x.com/4k/a.jpg", "https://x.com/large/a.jpg"] });
    const result = await saveToFolder([it4k], asHandle(root), "Ref", fetchFn, () => {});
    expect(result.failed).toEqual([]);
    expect(((await root.getDirectoryHandle("Ref")) as FakeDir).files()).toEqual(["a.jpg"]);
  });

  it("sanitises the folder name it is given", async () => {
    const root = new FakeDir("root");
    const result = await saveToFolder([item()], asHandle(root), "a/b: c", okFetch(), () => {});
    expect(result.folderName).toBe("a-b- c");
  });

  it("downloads mode sanitises the folder name", async () => {
    const calls: chrome.downloads.DownloadOptions[] = [];
    const download = vi.fn(async (o: chrome.downloads.DownloadOptions) => (calls.push(o), 1));
    await saveToDownloads([item()], "localhost:5173", download as unknown as typeof chrome.downloads.download, () => {});
    expect(calls[0].filename).toBe("Slop Refs/localhost-5173/a.jpg");
  });

  it("downloads mode reports a download that is interrupted after it started", async () => {
    const download = vi.fn(async () => 7);
    const waitForEnd = vi.fn(async (id: number) => (id === 7 ? "NETWORK_FAILED" : null));
    const result = await saveToDownloads(
      [item({ key: "z" })],
      "Ref",
      download as unknown as typeof chrome.downloads.download,
      () => {},
      waitForEnd,
    );
    expect(waitForEnd).toHaveBeenCalledWith(7);
    expect(result.failed).toEqual([{ key: "z", error: "NETWORK_FAILED" }]);
  });
});

describe("review 2", () => {
  it("#4 downloads mode tries the next candidate when a download is interrupted", async () => {
    const calls: string[] = [];
    const download = vi.fn(async (o: chrome.downloads.DownloadOptions) => (calls.push(o.url), calls.length));
    const waitForEnd = vi.fn(async (id: number) => (id === 1 ? "SERVER_BAD_CONTENT" : null));
    const it4k = item({ key: "a", url: "https://x.com/4k/a.jpg", candidates: ["https://x.com/4k/a.jpg", "https://x.com/large/a.jpg"] });
    const result = await saveToDownloads([it4k], "Ref", download as unknown as typeof chrome.downloads.download, () => {}, waitForEnd);
    expect(calls).toEqual(["https://x.com/4k/a.jpg", "https://x.com/large/a.jpg"]);
    expect(result.failed).toEqual([]);
  });

  it("#10 a write that fails half way leaves no empty file behind", async () => {
    const root = new FakeDir("root");
    root.failWrites = true;
    const result = await saveToFolder([item({ key: "a", url: "https://x.com/photo.jpg" })], asHandle(root), "Ref", okFetch(), () => {});
    expect(result.failed).toHaveLength(1);
    expect(((await root.getDirectoryHandle("Ref")) as FakeDir).files()).toEqual([]);
  });
});
