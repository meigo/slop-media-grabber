// The toolbar button opens (or refreshes) the gallery tab for the clicked tab.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  const url = chrome.runtime.getURL(`gallery.html?tab=${tab.id}`);
  const [existing] = await chrome.tabs.query({ url });
  if (existing?.id !== undefined) {
    await chrome.tabs.update(existing.id, { active: true });
    if (existing.windowId !== undefined) await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.reload(existing.id);
    return;
  }
  await chrome.tabs.create({ url, index: tab.index + 1, windowId: tab.windowId });
});
