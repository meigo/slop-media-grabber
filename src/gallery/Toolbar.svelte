<script lang="ts">
  import { MIN_SIZE_OPTIONS, type ResolutionFilter } from "../core/filters";
  import type { MediaKind } from "../shared/types";
  import { TILE_SIZE, type Gallery } from "./state.svelte";

  let { g }: { g: Gallery } = $props();

  const KINDS: { kind: MediaKind; label: string }[] = [
    { kind: "image", label: "Images" },
    { kind: "video", label: "Video" },
    { kind: "audio", label: "Audio" },
  ];
  const RESOLUTIONS: { value: ResolutionFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "full", label: "Full size" },
    { value: "thumb", label: "Thumbnail only" },
  ];

  function toggleKind(kind: MediaKind) {
    const kinds = new Set(g.filters.kinds);
    if (kinds.has(kind)) kinds.delete(kind);
    else kinds.add(kind);
    g.setFilters({ kinds });
  }

  const hidden = $derived(g.items.length - g.visible.length);
  const selectedVisible = $derived(g.toSave.length);
</script>

<div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
  <div class="flex gap-1">
    {#each KINDS as k (k.kind)}
      <button
        class="rounded px-2 py-1 {g.filters.kinds.has(k.kind) ? 'bg-neutral-700 text-white' : 'bg-neutral-800 text-neutral-500'}"
        onclick={() => toggleKind(k.kind)}>{k.label}</button
      >
    {/each}
  </div>

  <label class="flex items-center gap-1.5 text-neutral-400">
    Min size
    <select
      class="rounded bg-neutral-800 px-1.5 py-1 text-neutral-100"
      value={g.filters.minSize}
      onchange={(e) => g.setFilters({ minSize: Number(e.currentTarget.value) })}
    >
      {#each MIN_SIZE_OPTIONS as size (size)}
        <option value={size}>{size === 0 ? "any" : `${size}px`}</option>
      {/each}
    </select>
  </label>

  <div class="flex overflow-hidden rounded">
    {#each RESOLUTIONS as r (r.value)}
      <button
        class="px-2 py-1 {g.filters.resolution === r.value ? 'bg-neutral-700 text-white' : 'bg-neutral-800 text-neutral-400'}"
        onclick={() => g.setFilters({ resolution: r.value })}>{r.label}</button
      >
    {/each}
  </div>

  {#if g.loadingMore}
    <button class="rounded bg-neutral-700 px-2 py-1" onclick={() => g.stopLoading()}>Stop</button>
    <span class="animate-pulse text-neutral-400">Scrolling the page…</span>
  {:else}
    <button class="rounded bg-neutral-800 px-2 py-1 hover:bg-neutral-700" onclick={() => g.loadMore()}>Load more</button>
  {/if}

  <label class="flex items-center gap-1.5 text-neutral-400" title="Tile size">
    <span class="text-xs">▫</span>
    <input
      type="range"
      class="w-24 accent-violet-400"
      min={TILE_SIZE.min}
      max={TILE_SIZE.max}
      step="20"
      value={g.tileSize}
      oninput={(e) => g.setTileSize(Number(e.currentTarget.value))}
    />
    <span class="text-base">◻</span>
  </label>

  <div class="ml-auto flex items-center gap-3 text-neutral-400">
    <span>{g.items.length} found · {hidden} hidden by filters · {selectedVisible} selected</span>
    <button class="text-violet-300 hover:underline" onclick={() => g.selectAll()}>All</button>
    <button class="text-violet-300 hover:underline" onclick={() => g.selectNone()}>None</button>
  </div>
</div>
