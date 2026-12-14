<script lang="ts">
  import { displayName, fileType } from "../core/filenames";
  import type { MediaItem } from "../shared/types";

  let {
    item,
    selected,
    ontoggle,
    onretry,
    onopen,
  }: { item: MediaItem; selected: boolean; ontoggle: (shift: boolean) => void; onretry: () => void; onopen: () => void } = $props();

  const fileName = $derived(displayName(item.url));
  const type = $derived(fileType(item));

  // If the page's own URL won't load here (expired, hotlink-protected), try the item's other URLs.
  const previews = $derived([...new Set(item.kind === "image" ? [item.displayUrl, item.url, ...item.candidates] : [item.url, ...item.candidates])]);
  let failedPreviews = $state(0);
  const preview = $derived(previews[failedPreviews]);
</script>

<div
  role="button"
  tabindex="0"
  class="group relative flex cursor-pointer flex-col overflow-hidden rounded-md bg-neutral-800 outline-2 -outline-offset-2 {selected
    ? 'outline outline-violet-400'
    : 'hover:outline hover:outline-neutral-600'}"
  onclick={(e) => ontoggle(e.shiftKey)}
  onkeydown={(e) => {
    if (e.key === " ") {
      e.preventDefault();
      ontoggle(e.shiftKey);
    } else if (e.key === "Enter") {
      e.preventDefault();
      onopen();
    }
  }}
  title={fileName}
>
  <!-- SVGs usually have no background and dark strokes: show them on light grey. -->
  <div class="flex aspect-square items-center justify-center overflow-hidden {type === 'SVG' ? 'bg-neutral-300' : 'bg-neutral-950'}">
    {#if item.kind !== "audio" && !preview}
      <span class="text-xs text-neutral-500">no preview</span>
    {:else if item.kind === "image"}
      <img src={preview} alt="" loading="lazy" class="h-full w-full object-contain" onerror={() => failedPreviews++} />
    {:else if item.kind === "video"}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video src={preview} muted preload="metadata" class="h-full w-full object-contain" onerror={() => failedPreviews++}></video>
    {:else}
      <span class="text-3xl text-neutral-500">♪</span>
    {/if}
  </div>

  <div class="flex items-center gap-1 px-2 py-1 text-xs text-neutral-300">
    <span class="tabular-nums">{item.width && item.height ? `${item.width}×${item.height}` : "…"}</span>
    <span class="rounded bg-neutral-700 px-1">{type}</span>
    {#if item.status === "resolving"}
      <span class="ml-auto animate-pulse text-neutral-400">finding full size…</span>
    {:else if item.status === "thumb" && item.postUrl}
      <span class="ml-auto text-amber-400" title="Ticking it opens the post behind it and fetches the full-size file">tick for full size</span>
    {:else if item.status === "thumb"}
      <span class="ml-auto text-amber-400">thumbnail only</span>
    {:else if item.status === "failed"}
      <span class="ml-auto text-amber-400">thumbnail only ·</span>
      <button
        class="text-violet-300 underline"
        onclick={(e) => {
          e.stopPropagation();
          onretry();
        }}>retry</button
      >
    {/if}
  </div>

  <button
    class="absolute top-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-black/60 text-sm text-white opacity-0 group-hover:opacity-100 focus:opacity-100 hover:bg-black/80"
    title="Preview (Enter)"
    aria-label="Preview"
    onclick={(e) => {
      e.stopPropagation();
      onopen();
    }}>⤢</button
  >

  {#if selected}
    <span class="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-violet-400 text-xs font-bold text-neutral-950">✓</span>
  {/if}
</div>
