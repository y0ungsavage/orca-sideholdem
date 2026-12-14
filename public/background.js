// Minimal MV3 background service worker for opening SideHoldem in the browser side panel.
if (typeof chrome !== 'undefined' && chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Ignore errors in environments where sidePanel behavior cannot be configured.
  });
}
