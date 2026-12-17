// Open side panel on icon click, like Ronin wallet.
chrome.runtime.onInstalled.addListener(() => {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
});
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.sidePanel.open({ windowId: tab.windowId });
  } catch (e) {
    // older Chrome: fall back to setPanelBehavior
    try { await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }); } catch (e2) {}
  }
});
