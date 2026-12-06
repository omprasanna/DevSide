/**
 * Cross-browser WebExtension API bridge supporting Chromium (Chrome/Edge)
 * and Firefox (browser.*), plus graceful fallback when previewing via `npm run dev`.
 */

interface FirefoxSidebarAction {
  open: () => Promise<void>;
  close: () => Promise<void>;
  toggle: () => Promise<void>;
}

interface ExtBrowser {
  runtime: typeof chrome.runtime;
  storage: typeof chrome.storage;
  tabs: typeof chrome.tabs;
  scripting: typeof chrome.scripting;
  permissions: typeof chrome.permissions;
  action: typeof chrome.action;
  contextMenus: typeof chrome.contextMenus;
  sidePanel?: typeof chrome.sidePanel;
  sidebarAction?: FirefoxSidebarAction;
}

declare global {
  interface EyeDropperResult {
    sRGBHex: string;
  }
  interface EyeDropperInstance {
    open: (options?: { signal?: AbortSignal }) => Promise<EyeDropperResult>;
  }
  interface Window {
    EyeDropper?: new () => EyeDropperInstance;
  }
}

export function getExtensionApi(): ExtBrowser | null {
  const g = globalThis as unknown as { browser?: ExtBrowser; chrome?: ExtBrowser };
  if (g.browser?.runtime?.id) return g.browser;
  if (g.chrome?.runtime?.id) return g.chrome;
  return null;
}

export function isExtensionContext(): boolean {
  return getExtensionApi() !== null;
}

export function isFirefoxBrowser(): boolean {
  const api = getExtensionApi();
  if (api?.sidebarAction) return true;
  if (typeof navigator !== 'undefined') {
    return /firefox/i.test(navigator.userAgent);
  }
  return false;
}

export function supportsNativeEyeDropper(): boolean {
  return typeof window !== 'undefined' && typeof window.EyeDropper === 'function';
}

export async function storageGet<T>(key: string, fallback: T): Promise<T> {
  const api = getExtensionApi();
  if (api?.storage?.local) {
    try {
      const result = await api.storage.local.get(key);
      return result[key] !== undefined ? (result[key] as T) : fallback;
    } catch {
      return fallback;
    }
  }
  try {
    const raw = localStorage.getItem(`devside:${key}`);
    return raw !== null ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function storageSet<T>(key: string, value: T): Promise<void> {
  const api = getExtensionApi();
  if (api?.storage?.local) {
    try {
      await api.storage.local.set({ [key]: value });
      return;
    } catch {
      // Ignore quota/context invalidation
    }
  }
  try {
    localStorage.setItem(`devside:${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage errors in preview mode
  }
}

export async function storageRemove(key: string): Promise<void> {
  const api = getExtensionApi();
  if (api?.storage?.local) {
    try {
      await api.storage.local.remove(key);
      return;
    } catch {
      // Ignore
    }
  }
  try {
    localStorage.removeItem(`devside:${key}`);
  } catch {
    // Ignore
  }
}

/**
 * MUST be invoked directly inside a user click handler with NO `await` before it,
 * so the browser preserves the user gesture for `permissions.request`.
 */
export function requestAllUrlsPermissionSync(): Promise<boolean> {
  const api = getExtensionApi();
  if (!api?.permissions) return Promise.resolve(false);
  return Promise.resolve(api.permissions.request({ origins: ['<all_urls>'] })).catch(() => false);
}

export async function hasAllUrlsPermission(): Promise<boolean> {
  const api = getExtensionApi();
  if (!api?.permissions) return false;
  try {
    return await api.permissions.contains({ origins: ['<all_urls>'] });
  } catch {
    return false;
  }
}

const RESTRICTED_PROTOCOLS = ['chrome:', 'edge:', 'about:', 'moz-extension:', 'chrome-extension:', 'view-source:'];

export function isRestrictedUrl(url?: string): boolean {
  if (!url) return false;
  const lower = url.toLowerCase();
  if (RESTRICTED_PROTOCOLS.some((p) => lower.startsWith(p))) return true;
  if (
    lower.startsWith('https://chromewebstore.google.com') ||
    lower.startsWith('https://chrome.google.com/webstore') ||
    lower.startsWith('https://addons.mozilla.org') ||
    lower.startsWith('https://microsoftedge.microsoft.com/addons')
  ) {
    return true;
  }
  return false;
}

export async function getActiveTab(): Promise<chrome.tabs.Tab | null> {
  const api = getExtensionApi();
  if (!api?.tabs) return null;
  try {
    const tabs = await api.tabs.query({ active: true, currentWindow: true });
    return tabs[0] ?? null;
  } catch {
    return null;
  }
}
