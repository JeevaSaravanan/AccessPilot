// =====================================================
// AccessPilot – Background Service Worker (MV3)
// Responsibilities:
//   • Open side panel when action icon is clicked
//   • Relay messages between side panel ↔ content script
//   • Capture screenshots on demand
//   • Forward /plan requests to backend
// =====================================================

import type { ExtMessage, ActionPlan, ExtSettings, DEFAULT_SETTINGS } from "./types";

// ── Side panel: open on icon click ────────────────────
chrome.action.onClicked.addListener((tab) => {
  if (tab.id == null) return;
  chrome.sidePanel.open({ tabId: tab.id }).catch(console.error);
});

// ── Set side panel behaviour: open per-tab ───────────
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch(console.error);

// ── Central message hub ───────────────────────────────
chrome.runtime.onMessage.addListener(
  (message: ExtMessage, sender, sendResponse) => {
    switch (message.type) {

      // Side panel requests a screenshot of active tab
      case "GET_SCREENSHOT": {
        captureScreenshot()
          .then((dataUrl) => sendResponse({ type: "SCREENSHOT_RESULT", dataUrl }))
          .catch((err) => sendResponse({ type: "ERROR", message: String(err) }));
        return true; // keep channel open for async response
      }

      // Side panel has a plan → relay to content script of active tab
      case "EXECUTE_PLAN": {
        getActiveTabId()
          .then((tabId) => {
            if (tabId == null) return;
            chrome.tabs.sendMessage(tabId, message).catch(console.error);
          })
          .catch(console.error);
        return false;
      }

      // Quick actions from side panel buttons → content script
      case "QUICK_ACTION": {
        getActiveTabId()
          .then((tabId) => {
            if (tabId == null) return;
            chrome.tabs.sendMessage(tabId, message).catch(console.error);
          })
          .catch(console.error);
        return false;
      }

      // Content script wants TTS spoken
      case "SPEAK": {
        chrome.tts.speak(message.text, { rate: 1.0 });
        return false;
      }

      default:
        return false;
    }
  }
);

// ── Helpers ───────────────────────────────────────────

async function captureScreenshot(): Promise<string> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) throw new Error("No active tab found");
  return chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 70 });
}

async function getActiveTabId(): Promise<number | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}
