<script lang="ts">
  import type { MediaItem } from "../shared/types";

  let {
    item,
    selected,
    ontoggle,
    onretry,
  }: { item: MediaItem; selected: boolean; ontoggle: (shift: boolean) => void; onretry: () => void } = $props();

  const fileName = $derived(item.url.startsWith("data:") ? "inline SVG" : decodeURIComponent(item.url.split("?")[0].split("/").pop() || item.url));
</script>

<div
  role="button"
  tabindex="0"
  class="group relative flex cursor-pointer flex-col overflow-hidden rounded-md bg-neutral-800 outline-2 -outline-offset-2 {selected
    ? 'outline outline-violet-400'
    : 'hover:outline hover:outline-neutral-600'}"
  onclick={(e) => ontoggle(e.shiftKey)}
  onkeydown={(e) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      ontoggle(e.shiftKey);
    }
  }}
  title={fileName}
>
  <div class="flex aspect-square items-center justify-center bg-neutral-950">
    {#if item.kind === "image"}
      <img src={item.displayUrl} alt="" loading="lazy" class="max-h-full max-w-full object-contain" />
    {:else if item.kind === "video"}
      <!-- svelte-ignore a11y_media_has_caption -->
      <video src={item.url} muted preload="metadata" class="max-h-full max-w-full object-contain"></video>
    {:else}
      <span class="text-3xl text-neutral-500">♪</span>
    {/if}
  </div>

  <div class="flex items-center gap-1 px-2 py-1 text-xs text-neutral-300">
    <span class="tabular-nums">{item.width && item.height ? `${item.width}×${item.height}` : "…"}</span>
    {#if item.kind !== "image"}
      <span class="rounded bg-neutral-700 px-1 uppercase">{item.kind}</span>
    {/if}
    {#if item.status === "resolving"}
      <span class="ml-auto animate-pulse text-neutral-400">finding full size…</span>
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

  {#if selected}
    <span class="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-violet-400 text-xs font-bold text-neutral-950">✓</span>
  {/if}
</div>
