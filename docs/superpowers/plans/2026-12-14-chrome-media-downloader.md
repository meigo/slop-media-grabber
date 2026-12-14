# Chrome Media Downloader Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An MV3 Chrome extension: toolbar click scans the active tab, opens a gallery tab of every media item at its best known resolution (one tile per picture), the user picks, and the files are written into `<root>/<page title>/`.

**Architecture:** The service worker only opens a gallery tab (`gallery.html?tab=<id>`). The gallery page does everything else: injects a self-contained scanner into the source tab (`chrome.scripting`), turns raw finds into deduplicated `MediaItem`s via per-site rules, runs site lookups *inside the source tab* (same-origin fetch with the user's session), and saves via the File System Access API (or `chrome.downloads` in Downloads mode). Pure logic (scan, rules, merge, filters, filenames, save orchestration) is unit-tested; Chrome glue and UI are verified by hand.

**Tech Stack:** Svelte 5 + TypeScript ~5.9, Vite 8, `@sveltejs/vite-plugin-svelte` 7, Tailwind 4 (`@tailwindcss/vite`), Vitest 4 + happy-dom, `idb-keyval`, `@types/chrome`. Versions match slop-paint.

**Spec:** `docs/superpowers/specs/2026-12-14-chrome-media-downloader-design.md`

## Global Constraints

- Manifest V3, Chrome desktop. Personal use, loaded unpacked from `dist/`.
- Required permissions exactly: `activeTab`, `scripting`, `storage`, `downloads`. Plus `optional_host_permissions: ["<all_urls>"]`, requested at first save only. No `content_scripts` in the manifest; no `host_permissions`.
- No popup: `chrome.action.onClicked` opens the gallery as a full tab.
- Never overwrite or merge: new folder per grab, ` (2)`, ` (3)`… on clashes (folders and files).
- Streamed media (`blob:` URLs, `.m3u8`, `.mpd`) is never offered. `data:` is offered only for inline SVG.
- A tile showing a thumbnail must say so (`thumbnail only`); dimensions shown are the measured ones.
- Downloads mode path: `Slop Refs/<folder name>/<file name>`, `conflictAction: "uniquify"`.
- Commits: conventional (`feat:`, `chore:`, `test:`), ending with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Page titles that are hostile to filesystems** (`/`, `:`, emoji, 300 chars, empty, only dots) → a safe, non-empty folder name. Test: Task 4 `sanitizeFolderName` cases.
2. **The same picture seen many times** (thumbnail in grid, `srcset` sizes, again after Load more) → exactly one tile, largest version. Test: Task 3 `mergeItems` across two scans.
3. **Some files fail mid-save** (403, network error) → the rest are written, failures listed with retry, folder still created once. Test: Task 5 saver test with one rejecting fetch.
4. **Source tab navigated or closed after the gallery opened** → Load more and lookups fail with a visible message, nothing hangs. Test: Task 7 queue test where `fetchText` rejects; UI message by hand (Task 6/7 checklists).
5. **Streamed or unsaveable sources** (`blob:` video, HLS, `data:` non-SVG, 1×1 tracking pixels) → not offered / filtered. Test: Task 2 scanner cases; Task 4 filter case for tiny sizes.

---

## File structure

```
package.json, tsconfig.json, svelte.config.js
vite.config.ts            # gallery.html + background.ts (ES modules)
vite.scanner.config.ts    # src/scanner/entry.ts → dist/scanner.js (IIFE, no imports)
public/manifest.json, public/icons/{16,48,128}.png
src/shared/types.ts       # FoundMedia, ScanResult, MediaItem, ResolvedMedia
src/scanner/scan.ts       # scanDocument(doc, win): FoundMedia[]
src/scanner/entry.ts      # defines globalThis.__cmdScan / __cmdScroll
src/rules/types.ts        # SiteRule
src/rules/generic.ts      # generic rewrite + key
src/rules/{pinterest,artstation,flickr,instagram}.ts
src/rules/index.ts        # ruleFor(host)
src/core/items.ts         # buildItems, mergeItems, expandItem
src/core/filters.ts       # Filters, visibleItems, initialSelection
src/core/filenames.ts     # sanitizeFolderName, fileNameFor, uniqueName
src/core/lookupQueue.ts   # LookupQueue (per-site concurrency + delay)
src/save/fsTarget.ts      # createUniqueDir, writeFile (on FileSystemDirectoryHandle)
src/save/rootStore.ts     # root handle in IndexedDB, permission checks
src/save/saver.ts         # saveToFolder, saveToDownloads
src/chrome/tab.ts         # injectScanner, scanTab, scrollTab, pageFetch
src/background.ts
src/gallery/{gallery.html,main.ts,App.svelte,Tile.svelte,Toolbar.svelte,SaveBar.svelte,state.svelte.ts,measure.ts}
tests/**                  # mirrors src; tests/fixtures/<site>/…
```

---

### Task 1: Scaffold that loads in Chrome

**Files:**
- Create: `package.json`, `tsconfig.json`, `svelte.config.js`, `vite.config.ts`, `vite.scanner.config.ts`, `public/manifest.json`, `public/icons/*.png`, `src/background.ts`, `src/gallery/gallery.html`, `src/gallery/main.ts`, `src/gallery/App.svelte` (placeholder showing `?tab=`), `src/scanner/entry.ts` (stub), `.gitignore` (`node_modules`, `dist`)
- Modify: `../SLOP-LSP-SETUP.md` status table (add `chrome-media-downloader | tsconfig.json | Done 2026-12-14, in the initial commit; not yet verified`)

**Interfaces:**
- Produces: build output `dist/manifest.json`, `dist/background.js`, `dist/scanner.js`, `dist/gallery.html`. Gallery URL `gallery.html?tab=<sourceTabId>`.

- [ ] **Step 1:** `npm init`, install dev deps listed in Tech Stack plus `vitest happy-dom @types/chrome typescript-svelte-plugin svelte-check`; dependency `idb-keyval`. Scripts: `build` = `vite build && vite build -c vite.scanner.config.ts`, `test` = `vitest run`, `check` = `svelte-check`.
- [ ] **Step 2:** tsconfig copied from slop-paint (incl. the `typescript-svelte-plugin` comment), `types: ["vite/client", "chrome"]`. `vite.config.ts`: `build.rollupOptions.input = { gallery: "src/gallery/gallery.html", background: "src/background.ts" }`, `entryFileNames: "[name].js"`, gallery HTML emitted at `dist/gallery.html` (set `root` or rename output so the path is flat). Scanner config: `build.lib` with `formats: ["iife"]`, `name: "cmdScanner"`, `fileName: () => "scanner.js"`, `emptyOutDir: false`. Vitest: `environment: "happy-dom"`.
- [ ] **Step 3:** manifest: `manifest_version: 3`, name "Slop Media Grabber", `action` with icons and no popup, `background: { service_worker: "background.js", type: "module" }`, permissions/optional host permissions per Global Constraints.
- [ ] **Step 4:** `background.ts`: on `action.onClicked(tab)`, if a tab with URL `chrome.runtime.getURL("gallery.html?tab=" + tab.id)` exists, focus it and `chrome.tabs.reload` it; else `chrome.tabs.create({ url, index: tab.index + 1 })`.
- [ ] **Step 5:** Verify: `npm run build && ls dist` → `background.js gallery.html manifest.json scanner.js icons …`; `npm run check` → 0 errors. Load `dist/` unpacked in `chrome://extensions`, click the button on any page → gallery tab shows the source tab id.
- [ ] **Step 6:** Commit `chore: scaffold MV3 extension (Svelte + TS + Vite)`.

### Task 2: Page scanner

**Files:**
- Create: `src/shared/types.ts`, `src/scanner/scan.ts`, `tests/scanner/scan.test.ts`
- Modify: `src/scanner/entry.ts`

**Interfaces:**
- Produces:
  ```ts
  type MediaKind = "image" | "video" | "audio";
  type FoundSource = "img" | "srcset" | "picture" | "css" | "video" | "audio" | "svg" | "meta" | "link";
  interface FoundMedia {
    url: string;             // absolute
    kind: MediaKind;
    source: FoundSource;
    width?: number; height?: number;   // natural/declared size if known (srcset: the w descriptor)
    postUrl?: string;        // href of nearest enclosing <a> (absolute), if any
    alt?: string;
  }
  interface ScanResult { pageUrl: string; title: string; host: string; items: FoundMedia[]; atEnd: boolean }
  function scanDocument(doc: Document, win: Window): FoundMedia[];
  // entry.ts (IIFE): globalThis.__cmdScan(): ScanResult; globalThis.__cmdScroll(): Promise<{ atEnd: boolean }>
  ```

- [ ] **Step 1: Write failing tests** (`scan.test.ts`, build DOM with `document.body.innerHTML`):
  - `img with srcset yields one find per candidate` — `<img src="a.jpg" srcset="a-300.jpg 300w, a-1200.jpg 1200w">` → urls include `a.jpg`, `a-1200.jpg` with `width: 1200`, `source: "srcset"`.
  - `picture sources are collected` — `<picture><source srcset="p.webp 800w"><img src="p.jpg"></picture>` → `p.webp` (`source: "picture"`).
  - `css background-image url is collected` — `<div style="background-image:url('bg.jpg')">` → `bg.jpg`, `source: "css"`.
  - `video with direct src and source children` — `<video src="v.mp4">` and `<video><source src="w.webm"></video>` → both, `kind: "video"`; `poster` collected as image.
  - `blob and streaming urls are excluded` — `<video src="blob:https://x/1">`, `<source src="s.m3u8">`, `<source src="s.mpd">` → none.
  - `inline svg becomes a data url` — `<svg width="40" height="40"><circle r="5"/></svg>` → one find, `url` starts `data:image/svg+xml`, `source: "svg"`.
  - `non-svg data urls are excluded` — `<img src="data:image/gif;base64,R0lGOD…">` → none.
  - `og:image meta and link to image file` — `<meta property="og:image" content="/og.jpg">`, `<a href="/big.png"><img src="/small.png"></a>` → `og.jpg` (`meta`), `big.png` (`link`), and `small.png` has `postUrl` ending `/big.png`.
  - `relative urls resolve against the page` — all results absolute.
- [ ] **Step 2:** `npx vitest run tests/scanner` → FAIL (module missing).
- [ ] **Step 3:** Implement `scanDocument`. CSS backgrounds: walk `doc.querySelectorAll("*")`, read `win.getComputedStyle(el).backgroundImage`, extract every `url(...)`. Link finds only for hrefs ending in an image/video/audio extension (`jpg jpeg png gif webp avif svg bmp tiff mp4 webm mov m4v mp3 m4a ogg wav flac`, query string ignored). Exclude `blob:`, `.m3u8`, `.mpd`, non-SVG `data:`. `entry.ts`: `__cmdScan` wraps it with `location.href`, `document.title`, `location.host`, `atEnd = scrollY + innerHeight >= scrollHeight - 2`; `__cmdScroll` scrolls `innerHeight * 0.9`, waits 800 ms, returns `atEnd`.
- [ ] **Step 4:** Tests PASS; `npm run build` still emits a single-file `scanner.js` (grep it: no `import` statements).
- [ ] **Step 5:** Commit `feat: scan the page for images, video and audio`.

### Task 3: Rules framework, generic rule, merging

**Files:**
- Create: `src/rules/types.ts`, `src/rules/generic.ts`, `src/rules/index.ts`, `src/core/items.ts`, `tests/rules/generic.test.ts`, `tests/core/items.test.ts`

**Interfaces:**
- Consumes: `FoundMedia`, `ScanResult` (Task 2).
- Produces:
  ```ts
  type ItemStatus = "full" | "thumb" | "resolving" | "failed";
  interface ResolvedMedia { key: string; kind: MediaKind; candidates: string[]; width?: number; height?: number }
  interface MediaItem {
    key: string; kind: MediaKind; site: string;
    displayUrl: string;        // what the page showed, used for the tile
    candidates: string[];      // full-size URLs to try, best first
    url: string;               // chosen URL (candidates[0] until measured)
    width?: number; height?: number;
    status: ItemStatus;
    postUrl?: string;          // set when a lookup can upgrade this item
    order: number;             // first-seen order on the page
  }
  interface Rewrite { key: string; candidates: string[]; full: boolean; postUrl?: string }
  interface SiteRule {
    id: string;
    matches(host: string): boolean;
    rewrite(found: FoundMedia, pageUrl: string): Rewrite | null;   // null → generic
    lookup?(postUrl: string, fetchText: (url: string, headers?: Record<string, string>) => Promise<string>): Promise<ResolvedMedia[]>;
    lookupConcurrency?: number; lookupDelayMs?: number;
  }
  function genericRewrite(found: FoundMedia): Rewrite;
  function ruleFor(host: string): SiteRule | null;          // registry; site rules added in Tasks 8–10
  function rewriteFound(found: FoundMedia, pageUrl: string, host: string): Rewrite;  // site rule, else generic
  function buildItems(scan: ScanResult, startOrder: number): MediaItem[];
  function mergeItems(existing: MediaItem[], incoming: MediaItem[]): MediaItem[];
  function expandItem(items: MediaItem[], key: string, resolved: ResolvedMedia[], site: string): MediaItem[];
  ```

- [ ] **Step 1: Write failing tests.**
  - generic: `key strips size suffix and size query params` — `https://x.com/a-300x200.jpg` and `https://x.com/a.jpg?w=300&h=200` both key to `x.com/a.jpg`; `full` is `true`; `candidates[0]` is the url itself.
  - generic: `link to larger image becomes the first candidate` — find with `postUrl` ending `.png` → `candidates = [postUrl, url]`.
  - items: `same key merges to one item keeping the largest` — two finds `a-300.jpg` (width 300) and `a.jpg?w=1200` (width 1200) → one item, `url` is the 1200 one, `displayUrl` the first seen.
  - items: `merge across scans keeps one tile and its order` — `mergeItems(buildItems(scan1, 0), buildItems(scan2WithSameImagePlusOneNew, n))` → length 2, original order kept.
  - items: `rule with full:false yields status thumb and postUrl` — stub rule registered via a test-only `registerRule` → item `status: "thumb"`, `postUrl` set.
  - items: `expandItem replaces one tile with N full tiles` — resolved length 3 → the item's slot now holds 3 `status: "full"` items in order; keys of existing items unaffected; a resolved key that already exists merges instead of duplicating.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Generic key: host + path with `-\d+x\d+` before the extension removed and query params `w h width height size resize fit quality q` dropped (other params kept). Largest = greater `width*height`; unknown size loses to known. Export `registerRule` from `rules/index.ts` for tests and site modules.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `feat: one item per picture via site rules and merging`.

### Task 4: Filters, preselection, file names

**Files:**
- Create: `src/core/filters.ts`, `src/core/filenames.ts`, `tests/core/filters.test.ts`, `tests/core/filenames.test.ts`

**Interfaces:**
- Consumes: `MediaItem` (Task 3).
- Produces:
  ```ts
  type ResolutionFilter = "all" | "full" | "thumb";
  interface Filters { kinds: Set<MediaKind>; minSize: number; resolution: ResolutionFilter }
  const DEFAULT_FILTERS: Filters;  // kinds all three, minSize 200, resolution "all"
  const MIN_SIZE_OPTIONS = [0, 100, 200, 400, 800];
  function passes(item: MediaItem, f: Filters): boolean;
  function visibleItems(items: MediaItem[], f: Filters): MediaItem[];
  function initialSelection(items: MediaItem[], f: Filters): Set<string>;   // keys
  function sanitizeFolderName(title: string, fallback: string): string;
  function fileNameFor(item: MediaItem, index: number, contentType?: string): string;
  function uniqueName(name: string, taken: Set<string>): string;            // adds to taken
  ```

- [ ] **Step 1: Write failing tests.**
  - `min size uses the longer side; unknown size passes; audio never size-filtered` — 150×150 hidden at 200; 1000×50 shown; no size shown; audio with no size shown at 800.
  - `tiny tracking pixel is hidden at default` — 1×1 hidden with `DEFAULT_FILTERS`.
  - `resolution filter` — `"full"` shows only `status: "full"`; `"thumb"` shows `thumb` and `failed`.
  - `initial selection ticks full items that pass filters only` — `thumb` items not selected.
  - `sanitizeFolderName` — `'A/B: C*?'` → `'A-B- C'`; 300-char title → ≤100 chars; `''` → fallback; `'...'` → fallback; emoji kept; leading/trailing spaces and dots trimmed.
  - `fileNameFor` — `https://x/a/photo.jpg?x=1` → `photo.jpg`; URL without extension + `contentType: "image/webp"` → ends `.webp`; URL with no usable name → `<site>-007.<ext>` for index 7; inline SVG → `<site>-007.svg`.
  - `uniqueName` — `a.jpg` twice → `a.jpg`, `a (2).jpg`; comparison case-insensitive (macOS).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Folder-name illegal set: `/ \ : * ? " < > |` and control chars → `-`; collapse whitespace; truncate to 100 on a code-point boundary. Content-type map covers the extensions listed in Task 2.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `feat: filters, preselection and safe file names`.

### Task 5: Saving

**Files:**
- Create: `src/save/fsTarget.ts`, `src/save/rootStore.ts`, `src/save/saver.ts`, `tests/save/fakeFs.ts` (in-memory `FileSystemDirectoryHandle` fake), `tests/save/saver.test.ts`

**Interfaces:**
- Consumes: `MediaItem`, `fileNameFor`, `uniqueName` (Task 4).
- Produces:
  ```ts
  function createUniqueDir(root: FileSystemDirectoryHandle, name: string): Promise<FileSystemDirectoryHandle>;
  interface SaveProgress { done: number; total: number; failed: { key: string; error: string }[]; folderName: string }
  function saveToFolder(items: MediaItem[], root: FileSystemDirectoryHandle, folderName: string,
    fetchFn: typeof fetch, onProgress: (p: SaveProgress) => void, concurrency?: number /* 4 */): Promise<SaveProgress>;
  function saveToDownloads(items: MediaItem[], folderName: string,
    download: typeof chrome.downloads.download, onProgress: (p: SaveProgress) => void): Promise<SaveProgress>;
  // rootStore (not unit-tested):
  function getRoot(): Promise<FileSystemDirectoryHandle | null>;
  function pickRoot(): Promise<FileSystemDirectoryHandle>;           // showDirectoryPicker({ mode: "readwrite" }) + store
  function rootPermission(h: FileSystemDirectoryHandle): Promise<PermissionState>;   // queryPermission
  function requestRootPermission(h: FileSystemDirectoryHandle): Promise<boolean>;    // must run in a click handler
  ```

- [ ] **Step 1: Write failing tests** (with `fakeFs.ts`):
  - `createUniqueDir adds (2), (3) when the folder exists` — root has `Ref` and `Ref (2)` → creates `Ref (3)`.
  - `saveToFolder writes every item with unique names` — two items both named `a.jpg` → `a.jpg`, `a (2).jpg` with the fetched bytes.
  - `one failing fetch does not stop the rest` — 3 items, fetch for #2 returns status 403 → 2 files written, `failed` has #2's key with `"HTTP 403"`, exactly one folder created.
  - `retrying with only failed items reuses the same folder` — pass the returned `folderName` back with an `existing` dir → no ` (2)` folder (add param `dir?: FileSystemDirectoryHandle` to `saveToFolder`; when given, skip `createUniqueDir`).
  - `extension comes from content-type when url has none` — response `image/png` → `.png`.
  - `saveToDownloads uses the Slop Refs path and uniquify` — stub records `{ filename: "Slop Refs/Ref/a.jpg", conflictAction: "uniquify" }`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Fetch with `{ credentials: "omit" }`; non-OK → failure `HTTP <status>`; thrown → failure with message. Write via `createWritable()` + `write(blob)` + `close()`. `rootStore` uses `idb-keyval` key `"root"`.
- [ ] **Step 4:** Tests PASS.
- [ ] **Step 5:** Commit `feat: save into a new folder per grab, or to Downloads`.

### Task 6: Gallery UI (scan, tiles, filters, select, save, load more)

**Files:**
- Create: `src/chrome/tab.ts`, `src/gallery/state.svelte.ts`, `src/gallery/measure.ts`, `src/gallery/Tile.svelte`, `src/gallery/Toolbar.svelte`, `src/gallery/SaveBar.svelte`
- Modify: `src/gallery/App.svelte`, `src/gallery/main.ts`

**Interfaces:**
- Consumes: everything from Tasks 2–5.
- Produces:
  ```ts
  // chrome/tab.ts
  function scanTab(tabId: number): Promise<ScanResult>;     // executeScript files:["scanner.js"], then func: () => __cmdScan()
  function scrollTab(tabId: number): Promise<{ atEnd: boolean }>;
  function pageFetch(tabId: number, url: string, headers?: Record<string, string>): Promise<string>;  // fetch in the tab, credentials "include"; rejects on non-OK
  // gallery/measure.ts
  function measure(item: MediaItem): Promise<Pick<MediaItem, "url" | "width" | "height">>;  // try candidates in order via Image / video metadata; first that loads wins
  ```
- Errors from `chrome.scripting` (tab closed / navigated / not permitted) surface as one banner: "Can't reach the source tab — it was closed or navigated. Click the extension button on the page again."

- [ ] **Step 1:** `state.svelte.ts`: `$state` for `items`, `selected: Set<string>`, `filters`, `page {title, host, url}`, `saving: SaveProgress | null`, `error`. On load: `scanTab` → `buildItems` → `selected = initialSelection(...)` → measure items (concurrency 6), updating sizes; items unticked by selection stay unticked after measuring.
- [ ] **Step 2:** UI per the spec's gallery sketch. Tile: image (or `<video muted preload="metadata">` / audio icon), measured `W×H`, type badge, `thumbnail only` label when `status !== "full"`, selected outline. Click toggles; shift-click selects the range of *visible* tiles; All/None act on visible tiles. Toolbar: kind toggles, min-size `<select>` from `MIN_SIZE_OPTIONS`, resolution `All / Full size / Thumbnail only`, counts (`found · hidden by filters · selected`), Load more / Stop.
- [ ] **Step 3:** Load more: loop `scrollTab` → `scanTab` → `mergeItems`; new full items get added to the selection; stop on `atEnd`, 20 steps, two scans with no new items, or Stop.
- [ ] **Step 4:** SaveBar, gated by one click per step (each needs its own user gesture):
  1. No root → button **Choose folder…** (`pickRoot`).
  2. `chrome.permissions.contains({ origins: ["<all_urls>"] })` false → button **Allow downloading from sites** (`chrome.permissions.request`); if refused, show "Without this, only Downloads mode can save these files." and leave Downloads mode available.
  3. Root permission not `granted` → button **Allow folder access** (`requestRootPermission`).
  4. Otherwise **Save N** → `saveToFolder`; progress bar; on finish "Saved N to <root>/<folder>" plus a failure list with **Retry failed** (same folder).
  Folder field prefilled `sanitizeFolderName(title, host)`, editable; root name shown with **Change…**; toggle **Downloads mode** (persisted in `chrome.storage.local`) switches the Save path to `saveToDownloads`, skipping steps 1–3.
- [ ] **Step 5:** Verify: `npm run check` 0 errors; `npm test` green; `npm run build`. Manual checklist (reload extension first):
  - Wikipedia article with images → tiles appear, icons hidden at min size 200, Save writes `<root>/<title>/` with files; save again → `<title> (2)`.
  - Page with `srcset` (e.g. a news site) → one tile per picture, largest size shown.
  - Infinite-scroll page → Load more adds tiles, Stop works.
  - Close the source tab, press Load more → the banner, no hang.
  - Downloads mode → files land in `~/Downloads/Slop Refs/<title>/`.
- [ ] **Step 6:** Commit `feat: gallery — scan, pick, filter and save`.

### Task 7: Lookups for selected items

**Files:**
- Create: `src/core/lookupQueue.ts`, `tests/core/lookupQueue.test.ts`
- Modify: `src/gallery/state.svelte.ts`, `src/gallery/Tile.svelte`

**Interfaces:**
- Consumes: `SiteRule.lookup`, `expandItem`, `pageFetch`.
- Produces:
  ```ts
  class LookupQueue {
    constructor(concurrency: number, delayMs: number);
    add<T>(job: () => Promise<T>): Promise<T>;
    clear(): void;     // pending jobs reject with Error("cancelled")
  }
  ```

- [ ] **Step 1: Write failing tests** (fake timers):
  - `never runs more than concurrency jobs at once`.
  - `waits delayMs between job starts`.
  - `a rejecting job rejects its promise and the queue continues`.
  - `clear rejects pending jobs`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Wire up: ticking an item with `status: "thumb"` and a `postUrl` sets `resolving` and queues `rule.lookup(postUrl, (u, h) => pageFetch(tabId, u, h))` on that site's queue (`lookupConcurrency ?? 2`, `lookupDelayMs ?? 500`). Success → `expandItem`, new tiles selected, then measured. Failure → `status: "failed"`, tile shows `thumbnail only · retry`; clicking retry re-queues. Unticking a `resolving` item does not cancel it (the result is just left unticked). A tile in `resolving` shows a spinner; Save is disabled while any selected item is `resolving`.
- [ ] **Step 6:** Commit `feat: look up full-size files for selected tiles`.

### Tasks 8–10: Site rules

Each site task follows the same shape. **Fixtures first:** save real markup/JSON from the live site (logged in where needed) under `tests/fixtures/<site>/`, strip personal data, then test against them. Before writing a rule, confirm the URL scheme below against the fixture; if the site has changed, follow the fixture and note it in the rule's header comment with the date.

#### Task 8: Pinterest and ArtStation

**Files:** `src/rules/pinterest.ts`, `src/rules/artstation.ts`, `tests/rules/{pinterest,artstation}.test.ts`, fixtures. Register both in `rules/index.ts`.

- [ ] **Step 1: Failing tests.**
  - Pinterest `matches` `pinterest.*` and `i.pinimg.com` hosts. `https://i.pinimg.com/236x/ab/cd/ef/abcdef.jpg` → `key "pin:abcdef"`, `candidates ["…/originals/ab/cd/ef/abcdef.jpg", "…/736x/ab/cd/ef/abcdef.jpg"]`, `full: true`. No lookup.
  - ArtStation: `https://cdna.artstation.com/p/assets/images/images/012/345/678/smaller_square/x.jpg?123` → `key "as:012/345/678"`, candidates `4k`, then `large` variants, `full: true`. A cover on an artist page whose `postUrl` is `https://www.artstation.com/artwork/AbCd12` → `full: false`, `postUrl` kept.
  - ArtStation `lookup("https://www.artstation.com/artwork/AbCd12", fetchText)` requests `https://www.artstation.com/projects/AbCd12.json` and, from the fixture, returns one `ResolvedMedia` per image asset (asset types other than images skipped unless they carry a direct video URL), candidates `4k` then `large`.
- [ ] **Step 2:** FAIL. **Step 3:** Implement. **Step 4:** PASS.
- [ ] **Step 5:** Manual: an ArtStation artist page → tick a cover → it expands into the project's images at full size, saved. A Pinterest board → tiles are `originals`.
- [ ] **Step 6:** Commit `feat: Pinterest and ArtStation full-size rules`.

#### Task 9: Flickr

**Files:** `src/rules/flickr.ts`, `tests/rules/flickr.test.ts`, fixtures.

- [ ] **Step 1: Failing tests.**
  - `https://live.staticflickr.com/65535/53412345678_abcdef1234_m.jpg` → `key "flickr:53412345678"`, candidates `[…_b.jpg]` (1024 px, same secret), `full: false`, `postUrl` = the enclosing photo page link (`/photos/<owner>/53412345678/`).
  - `lookup(photoPageUrl)` on the saved photo-page fixture returns one `ResolvedMedia` whose first candidate is the largest size in the page's embedded sizes data (`o`, else `k`, `h`, `b`), with its width and height.
- [ ] **Step 2–4:** FAIL → implement (parse the embedded JSON in the photo page HTML; regex for the sizes object, then `JSON.parse`) → PASS. Flickr queue: concurrency 2, delay 500 ms.
- [ ] **Step 5:** Manual: a photostream → tick → `_o`/`_k` sizes saved.
- [ ] **Step 6:** Commit `feat: Flickr full-size rule`.

#### Task 10: Instagram

**Files:** `src/rules/instagram.ts`, `tests/rules/instagram.test.ts`, fixtures.

- [ ] **Step 1: Failing tests.**
  - `shortcodeToMediaId("C0abcDEF123")` equals the id captured alongside the fixture (base64url alphabet `A–Z a–z 0–9 - _`, as BigInt).
  - CDN find (`*.cdninstagram.com` / `*.fbcdn.net`) → `key "ig:<last path segment>"` (same picture at different `stp` sizes shares it), `candidates [url]`; if `postUrl` matches `/p/<code>/` or `/reel/<code>/` → `full: false` with that postUrl; on a single post page with a 1080w `srcset` → `full: true`.
  - `lookup("https://www.instagram.com/p/<code>/", fetchText)` calls `https://www.instagram.com/api/v1/media/<mediaId>/info/` with header `X-IG-App-ID: 936619743392459`, and from the fixture returns: every carousel slide (`carousel_media`), each with the largest `image_versions2.candidates` entry; for videos, the largest `video_versions` URL with `kind: "video"`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Instagram queue: concurrency 1, delay 1500 ms.
- [ ] **Step 5:** Manual, logged in: a profile → tick 3 posts incl. a carousel and a reel → expand to every slide and the video; save. A single post page → preselected at full size without lookups.
- [ ] **Step 6:** Commit `feat: Instagram full-size rule`.

### Task 11: README

- [ ] **Step 1:** `README.md`: what it does, `npm install && npm run build`, load `dist/` unpacked, the first-save prompts (folder, site access, folder access), Downloads mode, supported sites and that their rules may break when sites change.
- [ ] **Step 2:** Commit `docs: README`.
