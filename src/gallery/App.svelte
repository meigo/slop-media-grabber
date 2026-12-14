<script lang="ts">
  const tabId = Number(new URLSearchParams(location.search).get("tab"));
</script>

<main class="p-4 text-sm">Source tab: {tabId}</main>
