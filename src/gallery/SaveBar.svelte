<script lang="ts">
  import type { MediaItem } from "../shared/types";
  import type { SaveFlow } from "./save.svelte";

  let {
    flow,
    items,
    folderName = $bindable(),
    blocked,
  }: { flow: SaveFlow; items: MediaItem[]; folderName: string; blocked: string | null } = $props();

  const p = $derived(flow.progress);
  const finished = $derived(p && !flow.running && p.done === p.total);
  const btn = "rounded bg-violet-500 px-3 py-1.5 font-medium text-white hover:bg-violet-400 disabled:opacity-40";
</script>

<div class="flex flex-col gap-2 text-sm">
  <div class="flex flex-wrap items-center gap-2">
    <span class="text-neutral-400">Folder:</span>
    {#if flow.downloadsMode}
      <span class="text-neutral-300">Downloads / Slop Refs /</span>
    {:else if flow.root}
      <span class="text-neutral-300">{flow.root.name} /</span>
      <button class="text-violet-300 hover:underline" onclick={() => flow.chooseRoot()}>Change…</button>
    {/if}
    <input class="min-w-64 flex-1 rounded bg-neutral-800 px-2 py-1.5 text-neutral-100" bind:value={folderName} spellcheck="false" />

    {#if flow.step === "pickRoot"}
      <button class={btn} onclick={() => flow.chooseRoot()}>Choose folder…</button>
    {:else if flow.step === "allowSites"}
      <button class={btn} onclick={() => flow.allowSites()}>Allow downloading from sites</button>
    {:else if flow.step === "allowFolder"}
      <button class={btn} onclick={() => flow.allowFolder()}>Allow folder access</button>
    {:else}
      <button
        class={btn}
        disabled={flow.running || !items.length || !folderName.trim() || blocked !== null}
        title={blocked ?? ""}
        onclick={() => flow.save(items, folderName.trim())}>Save {items.length}</button
      >
    {/if}

    <label
      class="flex items-center gap-1.5 text-neutral-400"
      title={'Saves to Downloads/Slop Refs. Needs Chrome\'s "Ask where to save each file before downloading" off (Settings ▸ Downloads), or Chrome asks for every file.'}
    >
      <input type="checkbox" checked={flow.downloadsMode} onchange={(e) => flow.setDownloadsMode(e.currentTarget.checked)} />
      Downloads mode
    </label>
  </div>

  {#if flow.sitesRefused && !flow.downloadsMode}
    <p class="text-amber-400">Without this, only Downloads mode can save these files.</p>
  {/if}
  {#if blocked}
    <p class="text-neutral-400">{blocked}</p>
  {/if}
  {#if flow.error}
    <p class="text-red-400">{flow.error}</p>
  {/if}

  {#if p}
    {#if flow.running}
      <div class="h-1.5 overflow-hidden rounded bg-neutral-800">
        <div class="h-full bg-violet-400 transition-all" style="width: {(100 * p.done) / Math.max(1, p.total)}%"></div>
      </div>
    {:else if finished}
      <p class="text-neutral-300">
        Saved {p.total - p.failed.length} to {flow.downloadsMode ? "Downloads/Slop Refs" : flow.root?.name}/{p.folderName}
        {#if p.failed.length}
          · <span class="text-amber-400">{p.failed.length} failed</span>
          <button class="text-violet-300 hover:underline" onclick={() => flow.retryFailed()}>Retry failed</button>
        {/if}
      </p>
      {#if p.failed.length}
        <ul class="max-h-24 overflow-auto text-xs text-neutral-500">
          {#each p.failed as f (f.key)}
            <li>{f.key}: {f.error}</li>
          {/each}
        </ul>
      {/if}
    {/if}
  {/if}
</div>
