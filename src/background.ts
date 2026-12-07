import { detectToolForText } from './utils/detect';
import type { PendingContextAction, RuntimeMessage } from './extension/types';

interface FirefoxSidebarAction {
  open: () => Promise<void>;
  toggle: () => Promise<void>;
}

interface ExtApi {
  runtime: typeof chrome.runtime;
  storage: typeof chrome.storage;
  tabs: typeof chrome.tabs;
  scripting: typeof chrome.scripting;
  action: typeof chrome.action;
  contextMenus: typeof chrome.contextMenus;
  sidePanel?: typeof chrome.sidePanel;
  sidebarAction?: FirefoxSidebarAction;
}

const ext: ExtApi =
  (globalThis as unknown as { browser?: ExtApi }).browser ??
  (globalThis as unknown as { chrome: ExtApi }).chrome;

const MENU_INSPECT_SELECTION = 'devside-inspect-selection';
const MENU_INSPECT_ELEMENT = 'devside-inspect-element';

async function configureSidePanelBehavior(): Promise<void> {
  if (ext.sidePanel?.setPanelBehavior) {
    try {
      await ext.sidePanel.setPanelBehavior({ openPanelOnActionClick: true });
    } catch (err) {
      console.error('DevSide: setPanelBehavior failed', err);
    }
  }
}

async function setupContextMenus(): Promise<void> {
  if (!ext.contextMenus) return;
  try {
    await new Promise<void>((resolve) => {
      ext.contextMenus.removeAll(() => resolve());
    });
    ext.contextMenus.create({
      id: MENU_INSPECT_SELECTION,
      title: 'Inspect selection in DevSide',
      contexts: ['selection'],
    });
    ext.contextMenus.create({
      id: MENU_INSPECT_ELEMENT,
      title: 'Inspect page element with DevSide',
      contexts: ['page'],
    });
  } catch (err) {
    console.error('DevSide: contextMenus setup failed', err);
  }
}

// Configure side panel immediately on service worker startup (Chromium)
void configureSidePanelBehavior();

ext.runtime.onInstalled.addListener(() => {
  void configureSidePanelBehavior();
  void setupContextMenus();
});

// Firefox sidebar toggle on toolbar icon click (must run synchronously in gesture)
if (ext.sidebarAction && ext.action?.onClicked) {
  ext.action.onClicked.addListener(() => {
    void ext.sidebarAction?.toggle();
  });
}

// Context menu clicks: preserve user gesture when opening sidebar/sidePanel
if (ext.contextMenus?.onClicked) {
  ext.contextMenus.onClicked.addListener((info, tab) => {
    // Open panel immediately in the gesture turn before awaiting storage
    if (ext.sidebarAction?.open) {
      void ext.sidebarAction.open();
    } else if (ext.sidePanel?.open && tab?.windowId !== undefined) {
      void ext.sidePanel.open({ windowId: tab.windowId });
    }

    void (async () => {
      try {
        if (info.menuItemId === MENU_INSPECT_SELECTION && info.selectionText) {
          const detected = detectToolForText(info.selectionText);
          const action: PendingContextAction = {
            type: 'selection',
            tool: detected.tool,
            input: info.selectionText,
            reason: detected.reason,
            nonce: Date.now(),
          };
          await ext.storage.local.set({ pendingContextAction: action });
        } else if (info.menuItemId === MENU_INSPECT_ELEMENT) {
          // Context menu grants activeTab immediately — inject first so restricted tabs don't leave UI stuck
          if (tab?.id !== undefined && ext.scripting?.executeScript) {
            try {
              await ext.scripting.executeScript({
                target: { tabId: tab.id },
                files: ['content.js'],
              });
              const action: PendingContextAction = {
                type: 'inspect-element',
                tool: 'color',
                reason: 'Inspect mode started from page menu',
                nonce: Date.now(),
              };
              await ext.storage.local.set({ pendingContextAction: action });
            } catch {
              const errorAction: PendingContextAction = {
                type: 'inspect-error',
                tool: 'color',
                reason: 'Cannot inspect elements on this restricted browser page.',
                nonce: Date.now(),
              };
              await ext.storage.local.set({ pendingContextAction: errorAction });
            }
          }
        }
      } catch (err) {
        console.error('DevSide: context menu handler error', err);
      }
    })();
  });
}

// Runtime message bridge (e.g., captureVisibleTab for Firefox Pixel Magnifier)
ext.runtime.onMessage.addListener((message: RuntimeMessage, _sender, sendResponse) => {
  if (message?.type === 'DEVSIDE_CAPTURE_TAB') {
    void (async () => {
      try {
        const requestedTabId = message.tabId;
        const requestedWindowId = message.windowId;

        let tab: chrome.tabs.Tab | undefined;
        if (requestedTabId !== undefined) {
          try {
            tab = await ext.tabs.get(requestedTabId);
          } catch {
            tab = undefined;
          }
          if (!tab || tab.id === undefined || tab.windowId === undefined) {
            sendResponse({ ok: false, error: 'Target tab is no longer available.' });
            return;
          }
          if (requestedWindowId !== undefined && tab.windowId !== requestedWindowId) {
            sendResponse({ ok: false, error: 'Target tab window mismatch.' });
            return;
          }
          if (tab.active !== true) {
            sendResponse({ ok: false, error: 'Target tab is no longer active.' });
            return;
          }
        } else if (requestedWindowId !== undefined) {
          const tabs = await ext.tabs.query({ active: true, windowId: requestedWindowId });
          tab = tabs[0];
          if (!tab || tab.windowId === undefined) {
            sendResponse({ ok: false, error: 'No active tab available.' });
            return;
          }
        } else {
          const tabs = await ext.tabs.query({ active: true, lastFocusedWindow: true });
          tab = tabs[0];
          if (!tab || tab.windowId === undefined) {
            sendResponse({ ok: false, error: 'No active tab available.' });
            return;
          }
        }

        // Verify the target tab is still the active tab in its window before capture.
        const activeTabs = await ext.tabs.query({ active: true, windowId: tab.windowId });
        if (!activeTabs.some((t) => t.id === tab!.id)) {
          sendResponse({ ok: false, error: 'Target tab is no longer active.' });
          return;
        }

        const dataUrl = await ext.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
        sendResponse({ ok: true, dataUrl });
      } catch (err) {
        sendResponse({
          ok: false,
          error: err instanceof Error ? err.message : 'Unable to capture tab.',
        });
      }
    })();
    return true;
  }
  return false;
});
