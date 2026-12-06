import { getActiveTab, getExtensionApi, isExtensionContext, isRestrictedUrl } from './browserApi';

export type InspectionStartResult =
  | { ok: true; tabId: number }
  | { ok: false; error: string };

/**
 * Requests site access (if needed) and injects the element inspector into the
 * active tab.
 *
 * `permissionPromise` must be created synchronously inside the originating user
 * gesture (see `requestAllUrlsPermissionSync`). Passing the promise in lets
 * callers finish any async work first while the permission prompt itself was
 * still requested during the gesture.
 */
export async function startElementInspection(
  permissionPromise: Promise<boolean>,
): Promise<InspectionStartResult> {
  if (!isExtensionContext()) {
    return { ok: false, error: 'Page Inspector requires running inside Chrome, Edge, or Firefox.' };
  }

  const granted = await permissionPromise;
  if (!granted) {
    return {
      ok: false,
      error: 'Site access permission is needed to inspect elements on webpages.',
    };
  }

  const api = getExtensionApi();
  const tab = await getActiveTab();
  if (!api || tab?.id === undefined) {
    return { ok: false, error: 'No active tab available.' };
  }
  if (isRestrictedUrl(tab.url)) {
    return { ok: false, error: 'Browser internal & store pages cannot be inspected.' };
  }

  try {
    await api.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js'],
    });
    return { ok: true, tabId: tab.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to inject inspector into this page.',
    };
  }
}
