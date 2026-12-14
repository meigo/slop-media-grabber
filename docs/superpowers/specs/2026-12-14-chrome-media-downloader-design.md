# Chrome Media Downloader — design

Date: 2026-12-14. Status: draft, awaiting approval (reviewer questions resolved).

## Intent

A Chrome extension for collecting **reference images (and direct-file video/audio)** from the
active tab. One click opens a gallery of everything the page shows; the user picks what they want
and saves it into a new folder named after the page.

The target sites are the hard ones: **Instagram, Flickr, ArtStation** and similar (Pinterest,
Behance, Tumblr, Reddit are in the same family). These show thumbnails, lazy-load on scroll, and
hide the full-size file behind another URL. Getting the **full-size file** rather than the
thumbnail is the point of the tool: a folder of 236 px thumbnails is a failure even if the
download "worked".

Sibling app `slop-video-downloader` (Tauri + yt-dlp) already handles streamed video
(YouTube/Vimeo/X). This extension does not compete with it.

## Goals

- Toolbar button → scans the active tab → opens the gallery.
- Gallery shows every media item found, at the best resolution known, with its real pixel size.
- User selects items (click, shift-click range, select all / none) and saves.
- Each save creates a new folder `<root>/<page title>/` and writes the selected files into it.
- Full-size resolution on known sites via per-site rules.
- "Load more": scroll the source page to trigger lazy loading, then re-scan and add new items.
- Filters: minimum size (on by default, hides icons/avatars/UI chrome), type (image / video /
  audio), and resolution: `All` (default) / `Full size` / `Thumbnail only`.
- Preselection: the gallery opens with a sensible selection already ticked (see Gallery).

## Non-goals

- Streamed video (HLS/DASH, MSE/blob URLs, YouTube-style). Not shown, or shown as unsupported.
- Watching network traffic (`webRequest`/`debugger`). Possible later add-on if page scan misses too much.
- Scanning in the background or on tabs the user didn't click.
- Bulk crawling across pages: following pagination, or opening items the user didn't select.
  (Looking up the post behind a *selected* tile is in scope — see Site rules.)
- Login handling, bypassing paywalls or private content beyond what the user's tab already shows.
- Image editing, tagging, a library browser.

## Anti-goals

- Saving thumbnails while claiming full size. When the full-size rule fails, the tile must show
  the size it actually has.
- Asking for "read and change all your data on all websites" at install time (it is asked once,
  at first save, and used only to fetch files — see Permissions).
- Duplicate tiles for the same picture.
- Silently overwriting existing files or folders.

## Constraints

- Manifest V3. Chrome desktop (macOS primary). **Personal use, loaded unpacked** — not aimed at
  the Chrome Web Store, so a broad optional host permission is acceptable.
- Chrome's `downloads` API can only write under the Downloads folder. Writing to a user-chosen
  folder needs the **File System Access API** (`showDirectoryPicker`), which works from an
  extension **tab page**, not from the action popup (the popup closes when a dialog opens).
- Directory handles can be stored in IndexedDB; Chrome re-asks for permission per session unless
  the user ticks "Allow on every visit".
- Writing bytes to a folder means the extension must `fetch` each file. Cross-origin fetches from
  the extension need host permission for the image host (CDNs differ from the page origin, e.g.
  `*.cdninstagram.com`, `cdna.artstation.com`, `live.staticflickr.com`).

## Approaches considered

**How media is found**

- **A. Page scan + per-site rules — chosen.** Injected script (via `activeTab` + `scripting`)
  collects `img`/`srcset`, `<picture><source>`, CSS `background-image`, `<video>`/`<audio>` with
  direct `src`/`<source>`, inline `<svg>`, `og:image`/`twitter:image` meta, and `<a href>` links
  pointing at image files. Per-site rules rewrite thumbnail URLs to full-size ones. Runs only on
  the clicked tab. Cost: site rules break when sites change markup/URL schemes.
- **B. A plus network observation.** Catches fetched-but-unreferenced media, but needs a broad
  always-on permission, is noisy, and still doesn't solve full size. Deferred.

**Stack**

- **Svelte + TypeScript + Vite — chosen.** Same stack as the other slop apps; the gallery has
  enough UI to warrant it. Includes `typescript-svelte-plugin` per `../SLOP-LSP-SETUP.md`.
- Plain JS, no build step. Rejected: gallery UI gets messy.

**Where files go**

- **Pick a root folder once (File System Access) — chosen.** Then one subfolder per grab.
- Save As per file — rejected, unusable for 30 files.
- One zip with one Save As — rejected, extra unzip step.
- A "Downloads" mode (via `chrome.downloads`, `Downloads/Slop Refs/<page title>/`) is kept as a
  secondary, user-chosen option.

## Decided behaviour

### Flow

1. User clicks the toolbar button on a page.
2. Background service worker injects the scanner into that tab and opens (or focuses) the gallery
   as a **full extension tab**, passing the source tab id.
3. Gallery shows items as they are resolved.
4. User filters/selects, edits the folder name if desired, clicks **Save**.
5. Files are written into `<root>/<folder name>/`; progress and per-file failures are shown.

### Saving

- First save: folder picker for the **root** folder (e.g. `~/Pictures/Refs`). Stored in IndexedDB.
  A "Change root folder…" control in the gallery.
- Each save creates `<root>/<page title>/`. Name is prefilled from the page title (sanitised for
  the filesystem), editable before saving. If it exists, append ` (2)`, ` (3)`… — never merge or
  overwrite.
- File names: original file name from the URL when meaningful; otherwise a generated one
  (`<site>-<index>`). Extension from the response `Content-Type` when the URL lacks one.
  Collisions inside one folder get ` (2)` suffixes.
- Secondary mode, chosen by the user in the gallery (a toggle next to the folder): save to
  Downloads via `chrome.downloads`. Not an automatic fallback. Same-name files use
  `conflictAction: "uniquify"`; folder-exists cannot be detected there, so files from two grabs of
  the same page may land in one folder — accepted for this mode. *(Builder's call, recorded.)*

### Permissions

- Required: `activeTab`, `scripting`, `storage`, `downloads`.
- `optional_host_permissions: ["<all_urls>"]`, requested once at the **first save** (a user
  gesture). Used only by the gallery/service worker to `fetch` media and to run site-rule lookups;
  no content scripts are registered on all sites.
- If the user declines: saving to a chosen folder works only for files the extension can fetch
  without it; the gallery says so and offers Downloads mode for the rest.

### Gallery

```
┌──────────────────────────────────────────────────────────────────────┐
│ instagram.com — "Some Artist (@someartist) • Instagram"              │
│ [Images ✓] [Video ✓] [Audio ✓]  Min size [200px ▾]   [Load more]    │
│ 48 found · 12 hidden by filters · 9 selected   [All] [None]         │
├──────────────────────────────────────────────────────────────────────┤
│ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐ ┌──────┐               │
│ │  ✓   │ │      │ │  ✓   │ │ ▶    │ │      │ │  ✓   │               │
│ └──────┘ └──────┘ └──────┘ └──────┘ └──────┘ └──────┘               │
│ 1440×1800 1080×1080 2048×… 720p mp4  …                               │
├──────────────────────────────────────────────────────────────────────┤
│ Folder: ~/Pictures/Refs / [Some Artist – Instagram      ]  [Save 9]  │
└──────────────────────────────────────────────────────────────────────┘
```

- Tile shows thumbnail, real pixel dimensions (from loading the resolved URL), type badge.
- A tile whose full-size rule didn't apply is visibly marked (e.g. "thumbnail only").
- **No duplicates:** every variant of one picture (thumbnail, `srcset` sizes, linked full-size,
  site-rule result) collapses into one tile showing the largest known version. Grouping key is
  per site rule (e.g. Instagram/Flickr media id) with a generic fallback (same URL minus size
  parameters / size suffixes).
- **Preselection** *(my call)*: on open, tick every item whose full size is already known and
  that passes the filters. Items that still need a lookup (grid tiles on Instagram, ArtStation,
  Flickr…) start unticked, so opening a 200-tile profile doesn't fire 200 lookups. Ticking one
  queues its lookup.
- Selection: click, shift-click range, All / None (All applies to visible, filtered items).

### Site rules

A rule module per site: matches hostname, and maps a found item (URL + element context, incl.
the enclosing post/project link) to the full-size media. Two stages:

1. **Sync rewrite** during the scan (URL pattern → larger URL) where the site allows it.
2. **Async lookup** for a *selected* item: fetch the post/project page or the site's JSON, using
   the user's logged-in session (`credentials: "include"`), and return **all** media in that post
   (Instagram carousel slides, every ArtStation project image, Flickr original/largest size). One
   tile can therefore expand into several tiles (one per image in the post), each preselected.

Lookups run through a per-site queue: low concurrency (1–2) and a delay between requests, so
normal use doesn't look like scraping. A failed lookup leaves the tile marked "thumbnail only"
with a retry button.

Initial set: Instagram, Flickr, ArtStation, Pinterest. More added as needed. Generic fallback for
all sites: largest `srcset` candidate, `<a href>` wrapping an image that points to a larger image
file.

### Load more

Scrolls the source tab down in steps (with a pause for lazy-load), re-scans, adds new items to
the gallery. Stops at page end, after N steps, or when the user presses Stop.

## Left to the builder

- Module layout, message protocol between service worker / scanner / gallery.
- Vite setup for MV3 (CRXJS or a plain multi-entry build).
- How each site rule derives full-size URLs and which endpoint/page each lookup uses (research
  each site's current scheme; expect it to need maintenance).
- Exact default minimum size, Load-more step count and delay.
- Concurrency of fetches during save; retry policy.
- Tests: unit tests for site rules and filename sanitising at minimum.
