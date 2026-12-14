// The toolbar button opens (or refreshes) the gallery tab for the clicked tab.
chrome.action.onClicked.addListener(async (tab) => {
  if (tab.id === undefined) return;
  const url = chrome.runtime.getURL(`gallery.html?tab=${tab.id}`);
  // getContexts finds our own pages without the "tabs" permission that tabs.query({ url }) would need.
  const [existing] = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB], documentUrls: [url] });
  if (existing && existing.tabId >= 0) {
    await chrome.tabs.update(existing.tabId, { active: true });
    if (existing.windowId >= 0) await chrome.windows.update(existing.windowId, { focused: true });
    await chrome.tabs.reload(existing.tabId);
    return;
  }
  await chrome.tabs.create({ url, index: tab.index + 1, windowId: tab.windowId });
});
