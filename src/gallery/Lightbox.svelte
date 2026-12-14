<script lang="ts">
  import { fileType } from "../core/filenames";
  import { tick } from "svelte";
  import { neighbour } from "../core/nav";
  import type { Gallery } from "./state.svelte";

  let { g }: { g: Gallery } = $props();

  const keys = $derived(g.visible.map((i) => i.key));
  // Follows the open item; if a lookup replaced it or a filter hid it, shows the one now in its place.
  const key = $derived(g.lightbox ? neighbour(keys, g.lightbox.key, 0, g.lightbox.index) : null);
  const item = $derived(key ? g.items.find((i) => i.key === key) : undefined);
  const index = $derived(key ? keys.indexOf(key) : -1);
  const selected = $derived(key ? g.selected.has(key) : false);

  let actualSize = $state(false);
  let failed = $state(false);
  let scroller = $state<HTMLDivElement>();
  $effect(() => {
    void key;
    actualSize = false;
    failed = false;
  });

  // Previewing a thumbnail fetches its full-size file (the lookup ticking would do), without ticking it.
  $effect(() => {
    if (item && item.status === "thumb" && item.postUrl) void g.resolve(item.key);
  });

  /** Toggles fit / 100%, keeping the clicked point under the cursor. */
  async function zoom(e: MouseEvent) {
    const img = e.currentTarget as HTMLImageElement;
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width;
    const fy = (e.clientY - r.top) / r.height;
    actualSize = !actualSize;
    await tick();
    if (!actualSize || !scroller) return;
    const after = img.getBoundingClientRect();
    scroller.scrollLeft += after.left + fx * after.width - e.clientX;
    scroller.scrollTop += after.top + fy * after.height - e.clientY;
  }

  function step(dir: number) {
    if (!g.lightbox) return;
    const next = neighbour(keys, g.lightbox.key, dir, g.lightbox.index);
    if (next) g.lightbox = { key: next, index: keys.indexOf(next) };
  }

  // Capture phase, so Space/Enter don't also reach the tile that had focus underneath.
  function onkey(e: KeyboardEvent) {
    if (!g.lightbox || !key) return;
    const handled = ["Escape", "ArrowLeft", "ArrowRight", " "];
    if (!handled.includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.key === "Escape") g.lightbox = null;
    else if (e.key === "ArrowLeft") step(-1);
    else if (e.key === "ArrowRight") step(1);
    else g.toggle(key, false);
  }
</script>

<svelte:window onkeydowncapture={onkey} />

{#if item && key}
  <div class="fixed inset-0 z-50 flex flex-col bg-black/90 text-neutral-100" role="dialog" aria-modal="true" aria-label="Preview">
    <div class="flex items-center gap-3 px-4 py-2 text-sm">
      <span class="text-neutral-400 tabular-nums">{index + 1} / {keys.length}</span>
      <span class="tabular-nums">{item.width && item.height ? `${item.width}×${item.height}` : "…"}</span>
      <span class="rounded bg-neutral-700 px-1 text-xs">{fileType(item)}</span>
      {#if item.status === "resolving"}
        <span class="animate-pulse text-neutral-400">finding full size…</span>
      {:else if item.status === "thumb" && item.postUrl}
        <span class="text-amber-400">thumbnail · tick for full size</span>
      {:else if item.status !== "full"}
        <span class="text-amber-400">thumbnail only</span>
      {/if}
      {#if item.kind === "image"}
        <span class="text-neutral-500">{actualSize ? "100% · click to fit" : "click image for 100%"}</span>
      {/if}
      <span class="ml-auto text-neutral-500">← → move · Space select · Esc close</span>
      <button
        class="rounded px-3 py-1 font-medium {selected ? 'bg-violet-500 text-white' : 'bg-neutral-700 text-neutral-200'}"
        onclick={() => g.toggle(key, false)}>{selected ? "✓ Selected" : "Select"}</button
      >
      <button class="px-2 text-xl text-neutral-400 hover:text-white" aria-label="Close" onclick={() => (g.lightbox = null)}>✕</button>
    </div>

    <div class="relative min-h-0 flex-1">
      <div class="h-full w-full overflow-auto" bind:this={scroller}>
        <!-- min-size full + fit-content: centred when smaller than the window, scrollable when larger. -->
        <div class="flex min-h-full min-w-full items-center justify-center {actualSize ? 'h-max w-max' : 'h-full w-full'}">
        {#if item.kind === "image"}
          <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
          <img
            src={failed ? item.displayUrl : item.url}
            alt=""
            class={actualSize ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}
            onclick={zoom}
            onerror={() => (failed = true)}
          />
        {:else if item.kind === "video"}
          <!-- svelte-ignore a11y_media_has_caption -->
          <video src={item.url} controls autoplay muted class="max-h-full max-w-full"></video>
        {:else}
          <audio src={item.url} controls></audio>
        {/if}
        </div>
      </div>
      {#if index > 0}
        <button class="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-2xl hover:bg-black/80" aria-label="Previous" onclick={() => step(-1)}>‹</button>
      {/if}
      {#if index < keys.length - 1}
        <button class="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-2 text-2xl hover:bg-black/80" aria-label="Next" onclick={() => step(1)}>›</button>
      {/if}
    </div>
  </div>
{/if}
