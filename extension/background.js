// Opens the side panel from the toolbar button or the keyboard command
// (default Ctrl+Shift+G on Mac, Alt+Shift+G elsewhere; change at chrome://extensions/shortcuts).
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(console.error);

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({ id: "ask-grok", title: "Ask Grok about \"%s\"", contexts: ["selection"] });
});

// Right-click > Ask Grok: an explicit user action, so we pass the selection to the panel.
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== "ask-grok" || !tab) return;
  await chrome.storage.session.set({ pendingSelection: { text: info.selectionText || "", url: tab.url, title: tab.title, at: Date.now() } });
  await chrome.sidePanel.open({ tabId: tab.id });
});
