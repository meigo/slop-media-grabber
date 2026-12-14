# Slop Media Grabber

A Chrome extension for collecting reference images (and direct video/audio files) from the page you are
looking at. Click the toolbar button: a gallery tab opens with every picture on the page, one tile per
picture at the largest size found. Tick what you want, and it is saved into a new folder named after the
page.

![The gallery tab, showing the photos found on a page with five of them ticked](docs/screenshot.jpg)

Streamed video (YouTube, Vimeo, X) is not handled.

## Install

**Download:** get `slop-media-grabber-<version>.zip` from the
[latest release](https://github.com/meigo/slop-media-grabber/releases/latest) and unzip it. In Chrome,
open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the unzipped
`slop-media-grabber` folder. To update, unzip the new version over it and click the reload icon on the
extension's card.

**From source:**

```sh
npm install
npm run build
```

In Chrome, open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick the
`dist/` folder. After rebuilding, click the reload icon on the extension's card.

## Using it

- **Click the toolbar button** on a page. The gallery opens next to it. Clicking again on the same page
  rescans it.
- **Filters:** Images / Video / Audio, a minimum size (the longer side; 200 px by default, which hides
  icons and avatars), and All / Full size / Thumbnail only.
- **Selection:** click a tile, shift-click a range, All / None (for the tiles shown). Pictures already at
  full size start ticked. **Save** writes the ticked tiles that are shown.
- **Tile size:** the slider in the toolbar (120–400 px, remembered).
- **Preview:** the ⤢ button on a tile (or Enter on a focused tile) opens it large. Click the image for
  100%; ← → move through the shown tiles, Space ticks, Esc closes.
- **Load more** scrolls the page step by step and adds what appears (infinite-scroll pages). Stop ends it.
- **Thumbnails:** on Instagram, ArtStation and Flickr, a grid tile is only a thumbnail. Ticking it looks up
  the post behind it, inside your tab with your login, and replaces the tile with every full-size file in
  that post (all carousel slides, all project images). Lookups are paced: Instagram one at a time, 1.5 s
  apart. A failed lookup shows "thumbnail only · retry".

### The first save

Each step is its own click, because Chrome only shows these prompts in response to one:

1. **Choose folder…**: pick the parent folder, e.g. `~/Pictures/Refs`. Each save makes a new folder
   inside it, named after the page (editable). An existing folder is never reused: you get `Name (2)`.
2. **Allow downloading from sites**: lets the extension fetch files from image servers (asked once; it
   does not run anything on pages in the background). If you refuse, use Downloads mode.
3. **Allow folder access**: Chrome may ask again in a new session. Choose "Allow on every visit" to stop
   that.

**Downloads mode** (checkbox) saves to `~/Downloads/Slop Refs/<folder>/` instead, with no prompts. There it
cannot tell whether the folder already exists, so grabbing a page twice may put both sets in one folder
(files are never overwritten).

**Downloads mode needs Chrome's "Ask where to save each file before downloading" turned off**
(Settings ▸ Downloads). With it on, Chrome opens a save dialog for every file, and an extension can't
override that (it passes `saveAs: false`, which Chrome ignores while the setting is on; checked
2026-12-14). Folder mode isn't affected by that setting.

## Troubleshooting

- **"Can't open this folder … because it contains system files"** when choosing the folder: Chrome
  doesn't allow some folders themselves to be picked, such as your home folder and `Library`. Make a
  folder inside one, e.g. `Pictures/Refs` (the picker has a **New Folder** button), and pick that.
- **A save dialog for every file in Downloads mode**: turn off Chrome's "Ask where to save each file
  before downloading" (Settings ▸ Downloads), or use folder mode.
- **Tiles that say "thumbnail only · retry"**: the lookup for the full-size file failed. The source tab
  must still be open on the same page. Site rules can also break when a site changes (see below).

## What it doesn't collect

Only files the page itself shows or links to. Files that a site hands out through its own download button
(stock sites such as Vecteezy or Freepik offering SVG/EPS, licence- or sign-in-gated downloads) are never on
the page, so they don't appear; the gallery offers the preview image instead. Use the site's button for
those. Streamed video (YouTube-style) isn't collected either.

## Site rules

`src/rules/`: Pinterest (originals), ArtStation (4k/large, project lookup), Flickr (largest size from the
photo page), Instagram (post lookup via the endpoint Instagram's web app uses). These depend on how the
sites work today and will need fixing when they change. Each rule's header comment says what it relies on.

The ArtStation and Instagram test fixtures in `tests/fixtures/` were written by hand from the known
response format, not captured. Replace them with real responses when you next check those rules.

## Development

```sh
npm test          # unit tests (vitest + happy-dom)
npm run check     # svelte-check
npm run build     # dist/: gallery + service worker, then the page scanner as a single IIFE
```

The icon is `assets/icon.svg` (colour `#eb66ff`). Regenerate the PNGs
with:

```sh
for s in 16 48 128; do magick -background none -density 400 assets/icon.svg -trim -resize ${s}x${s} -gravity center -extent ${s}x${s} public/icons/$s.png; done
```

## License

[MIT](LICENSE)
