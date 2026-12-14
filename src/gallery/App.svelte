<script lang="ts">
  import { onMount } from "svelte";
  import Lightbox from "./Lightbox.svelte";
  import SaveBar from "./SaveBar.svelte";
  import Tile from "./Tile.svelte";
  import Toolbar from "./Toolbar.svelte";
  import { SaveFlow } from "./save.svelte";
  import { Gallery } from "./state.svelte";

  const g = new Gallery(Number(new URLSearchParams(location.search).get("tab")));
  const flow = new SaveFlow();

  onMount(() => {
    void g.init();
    void flow.init();
  });

  const blocked = $derived(g.toSave.some((i) => i.status === "resolving") ? "Waiting for full-size lookups…" : null);
</script>

<svelte:head>
  <title>{g.page.title ? `Grab — ${g.page.title}` : "Media Grabber"}</title>
</svelte:head>

<div class="flex h-screen flex-col bg-neutral-900 text-neutral-100">
  <header class="flex flex-col gap-3 border-b border-neutral-800 px-4 py-3">
    <h1 class="truncate text-sm text-neutral-400">
      <span class="text-neutral-200">{g.page.host}</span>{#if g.page.title} — {g.page.title}{/if}
    </h1>
    <Toolbar {g} />
  </header>

  <main class="flex-1 overflow-auto p-4">
    {#if g.error}
      <p class="mb-4 rounded bg-red-950 px-3 py-2 text-sm text-red-300">{g.error}</p>
    {/if}
    {#if g.scanning}
      <p class="text-sm text-neutral-400">Scanning the page…</p>
    {:else if !g.items.length && !g.error}
      <p class="text-sm text-neutral-400">No images, video or audio found on this page.</p>
    {:else}
      <div class="grid gap-3" style="grid-template-columns: repeat(auto-fill, minmax({g.tileSize}px, 1fr))">
        {#each g.visible as item (item.key)}
          <Tile {item} selected={g.selected.has(item.key)} ontoggle={(shift) => g.toggle(item.key, shift)} onretry={() => g.resolve(item.key)}
            onopen={() => (g.lightbox = { key: item.key, index: g.visible.indexOf(item) })}
          />
        {/each}
      </div>
    {/if}
  </main>

  <Lightbox {g} />

  <footer class="border-t border-neutral-800 px-4 py-3">
    <SaveBar {flow} items={g.toSave} bind:folderName={g.folderName} {blocked} />
  </footer>
</div>
