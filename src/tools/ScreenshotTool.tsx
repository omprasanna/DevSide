import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Maximize2,
  Crop,
  Download,
  Copy,
  Check,
  Pencil,
  X,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import type { ExternalTrigger, RuntimeMessage } from '../extension/types';
import { clampCropRect, computeFullPageSlices, formatBytes, type PixelRect } from '../utils/screenshot';
import { saveScreenshotToDb } from '../utils/screenshotStore';

interface CapturedShot {
  blob: Blob;
  objectUrl: string;
  width: number;
  height: number;
  title: string;
  url: string;
  mode: 'visible' | 'fullpage' | 'region';
}

interface ScreenshotToolProps {
  externalModeTrigger: ExternalTrigger & { mode: 'visible' | 'fullpage' | null };
  onConsumeExternalTrigger: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode captured image.'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Canvas export failed.'));
      },
      mime,
      quality,
    );
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => window.setTimeout(r, ms));
}

export function ScreenshotTool({
  externalModeTrigger,
  onConsumeExternalTrigger,
  onToast,
}: ScreenshotToolProps) {
  const [shot, setShot] = useState<CapturedShot | null>(null);
  const [busyMode, setBusyMode] = useState<'visible' | 'fullpage' | 'region' | null>(null);
  const [progress, setProgress] = useState<{ current: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<'png' | 'webp'>('png');
  const [copiedImg, setCopiedImg] = useState(false);

  const cancelRef = useRef(false);
  const selectorTabIdRef = useRef<number | null>(null);
  const shotRef = useRef<CapturedShot | null>(null);

  useEffect(() => {
    shotRef.current = shot;
  }, [shot]);

  // Revoke object URL on unmount & clean up active region selector
  useEffect(() => {
    return () => {
      if (shotRef.current) URL.revokeObjectURL(shotRef.current.objectUrl);
      const tabId = selectorTabIdRef.current;
      if (tabId !== null) {
        const api = getExtensionApi();
        void api?.tabs.sendMessage(tabId, { type: 'DEVSIDE_STOP_REGION_SELECT' } satisfies RuntimeMessage).catch(() => {});
      }
    };
  }, []);

  const updateShot = useCallback((next: CapturedShot) => {
    setShot((prev) => {
      if (prev) URL.revokeObjectURL(prev.objectUrl);
      return next;
    });
  }, []);

  const captureTabDataUrl = async (tabId?: number, windowId?: number): Promise<string> => {
    const api = getExtensionApi();
    if (!api) throw new Error('Extension context unavailable.');
    const resp = (await api.runtime.sendMessage({
      type: 'DEVSIDE_CAPTURE_TAB',
      tabId,
      windowId,
    } satisfies RuntimeMessage)) as { ok: boolean; dataUrl?: string; error?: string };
    if (!resp?.ok || !resp.dataUrl) {
      throw new Error(resp?.error ?? 'Failed to capture visible tab.');
    }
    return resp.dataUrl;
  };

  const captureVisibleWithPerm = useCallback(
    (permPromise: Promise<boolean>) => {
      setError(null);
      setBusyMode('visible');

      void (async () => {
        try {
          const granted = await permPromise;
          if (!granted) {
            setError('Site access permission is required to capture tab screenshots.');
            return;
          }
          const tab = await getActiveTab();
          if (!tab?.id) {
            setError('No active webpage tab found.');
            return;
          }
          if (isRestrictedUrl(tab.url)) {
            setError('Cannot capture restricted browser or store pages.');
            return;
          }

          const dataUrl = await captureTabDataUrl(tab.id, tab.windowId);
          const img = await loadImage(dataUrl);
          const canvas = document.createElement('canvas');
          canvas.width = img.naturalWidth;
          canvas.height = img.naturalHeight;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2D context unavailable.');
          ctx.drawImage(img, 0, 0);

          const blob = await canvasToBlob(canvas, 'image/png');
          updateShot({
            blob,
            objectUrl: URL.createObjectURL(blob),
            width: canvas.width,
            height: canvas.height,
            title: tab.title || 'screenshot',
            url: tab.url || '',
            mode: 'visible',
          });
          onToast('Captured visible area');
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Screenshot capture failed.');
        } finally {
          setBusyMode(null);
        }
      })();
    },
    [onToast, updateShot],
  );

  const captureFullPageWithPerm = useCallback(
    (permPromise: Promise<boolean>) => {
      setError(null);
      setBusyMode('fullpage');
      setProgress(null);
      cancelRef.current = false;

      void (async () => {
        const api = getExtensionApi();
        let tabId: number | undefined;
        let tabWindowId: number | undefined;
        let origX = 0;
        let origY = 0;

        try {
          const granted = await permPromise;
          if (!granted) {
            setError('Site access permission is required for full-page screenshots.');
            return;
          }
          const tab = await getActiveTab();
          if (!api || tab?.id === undefined) {
            setError('No active webpage tab found.');
            return;
          }
          if (isRestrictedUrl(tab.url)) {
            setError('Cannot capture restricted browser or store pages.');
            return;
          }
          tabId = tab.id;
          tabWindowId = tab.windowId;

          // Step 1: Prepare page & measure scroll dimensions
          const [{ result: metrics }] = await api.scripting.executeScript({
            target: { tabId },
            func: () => {
              const docEl = document.documentElement;
              const origScrollX = window.scrollX;
              const origScrollY = window.scrollY;
              const st = document.createElement('style');
              st.id = '__devside-shot-prep';
              st.textContent = `
                html, body { scroll-behavior: auto !important; }
                html::-webkit-scrollbar, body::-webkit-scrollbar { display: none !important; }
                html { scrollbar-width: none !important; }
              `;
              document.head.appendChild(st);
              return {
                scrollHeight: Math.max(
                  document.body?.scrollHeight ?? 0,
                  docEl.scrollHeight,
                  window.innerHeight,
                ),
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                origScrollX,
                origScrollY,
              };
            },
          });

          if (!metrics) throw new Error('Could not read page scroll dimensions.');
          origX = metrics.origScrollX;
          origY = metrics.origScrollY;

          const plan = computeFullPageSlices(metrics.scrollHeight, metrics.viewportHeight);
          setProgress({ current: 0, total: plan.slices.length });

          let stitchCanvas: HTMLCanvasElement | null = null;
          let stitchCtx: CanvasRenderingContext2D | null = null;
          let scaleY = 1;

          for (let i = 0; i < plan.slices.length; i++) {
            if (cancelRef.current) {
              onToast('Full-page capture cancelled', 'info');
              return;
            }

            const activeTabCheck = await getActiveTab();
            if (activeTabCheck?.id !== tabId) {
              throw new Error('Active tab changed during full-page capture.');
            }

            const slice = plan.slices[i];
            // Keep fixed/sticky UI in the first frame; hide it for the rest so
            // repeated headers do not appear in every stitched slice.
            const hideFixed = i > 0;

            await api.scripting.executeScript({
              target: { tabId },
              args: [slice.scrollY, hideFixed],
              func: (targetY: number, shouldHideFixed: boolean) => {
                if (shouldHideFixed) {
                  const nodes = document.querySelectorAll('body *');
                  const maxScan = Math.min(nodes.length, 2000);
                  for (let k = 0; k < maxScan; k++) {
                    const el = nodes[k] as HTMLElement;
                    if (el.dataset.devsideFixedHidden) continue;
                    const pos = window.getComputedStyle(el).position;
                    if (pos === 'fixed' || pos === 'sticky') {
                      el.dataset.devsideFixedHidden = el.style.visibility || '__empty__';
                      el.style.visibility = 'hidden';
                    }
                  }
                }
                window.scrollTo(0, targetY);
              },
            });

            // Respect Chrome/Edge MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2/sec)
            await sleep(i === 0 ? 180 : 560);
            if (cancelRef.current) return;

            const activeTabBeforeCapture = await getActiveTab();
            if (activeTabBeforeCapture?.id !== tabId) {
              throw new Error('Active tab changed during full-page capture.');
            }
            const dataUrl = await captureTabDataUrl(tabId, tabWindowId);
            const img = await loadImage(dataUrl);

            if (!stitchCanvas) {
              scaleY = img.naturalHeight / Math.max(1, metrics.viewportHeight);
              stitchCanvas = document.createElement('canvas');
              stitchCanvas.width = img.naturalWidth;
              stitchCanvas.height = Math.round(plan.totalHeight * scaleY);
              stitchCtx = stitchCanvas.getContext('2d');
              if (!stitchCtx) throw new Error('Canvas 2D context unavailable.');
            }

            const sy = Math.round(slice.sourceY * scaleY);
            const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(slice.sliceHeight * scaleY)));
            const dy = Math.round(slice.destY * scaleY);
            stitchCtx!.drawImage(img, 0, sy, img.naturalWidth, sh, 0, dy, img.naturalWidth, sh);
            setProgress({ current: i + 1, total: plan.slices.length });
          }

          if (!stitchCanvas) throw new Error('No screenshot frames captured.');
          const blob = await canvasToBlob(stitchCanvas, 'image/png');
          updateShot({
            blob,
            objectUrl: URL.createObjectURL(blob),
            width: stitchCanvas.width,
            height: stitchCanvas.height,
            title: tab.title || 'full-page',
            url: tab.url || '',
            mode: 'fullpage',
          });
          onToast(
            plan.truncated
              ? 'Captured full page (capped at 16,000px height)'
              : 'Captured full-page screenshot',
          );
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Full-page capture failed.');
        } finally {
          if (api && tabId !== undefined) {
            try {
              await api.scripting.executeScript({
                target: { tabId },
                args: [origX, origY],
                func: (x: number, y: number) => {
                  document.getElementById('__devside-shot-prep')?.remove();
                  document.querySelectorAll<HTMLElement>('[data-devside-fixed-hidden]').forEach((el) => {
                    const prev = el.dataset.devsideFixedHidden;
                    el.style.visibility = prev === '__empty__' ? '' : (prev ?? '');
                    delete el.dataset.devsideFixedHidden;
                  });
                  window.scrollTo(x, y);
                },
              });
            } catch {
              // Tab may have navigated or closed
            }
          }
          setBusyMode(null);
          setProgress(null);
        }
      })();
    },
    [onToast, updateShot],
  );

  // Listen for Region/Element selector result
  useEffect(() => {
    const api = getExtensionApi();
    if (!api?.runtime?.onMessage) return;

    const listener = (message: RuntimeMessage, sender?: { tab?: { id?: number } }) => {
      if (message?.type === 'DEVSIDE_REGION_CANCELLED') {
        selectorTabIdRef.current = null;
        setBusyMode(null);
        return;
      }

      if (message?.type === 'DEVSIDE_REGION_SELECTED') {
        // Bind the selection to the tab that produced it. `sender.tab` is the
        // authoritative source; the stored id and message payload cover
        // side-panel re-opens and races around selector initialization.
        const sourceTabId =
          sender?.tab?.id ?? message.tabId ?? selectorTabIdRef.current ?? undefined;
        selectorTabIdRef.current = null;
        void (async () => {
          try {
            const tab = await getActiveTab();
            if (sourceTabId === undefined || tab?.id !== sourceTabId) {
              setError(
                'The selected tab is no longer active. Switch back to it and start region capture again.',
              );
              return;
            }
            const dataUrl = await captureTabDataUrl(tab.id, tab.windowId);
            const img = await loadImage(dataUrl);
            const crop: PixelRect = clampCropRect(message.rect, message.viewport, {
              width: img.naturalWidth,
              height: img.naturalHeight,
            });
            const canvas = document.createElement('canvas');
            canvas.width = crop.width;
            canvas.height = crop.height;
            const ctx = canvas.getContext('2d');
            if (!ctx) throw new Error('Canvas 2D context unavailable.');
            ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);

            const blob = await canvasToBlob(canvas, 'image/png');
            updateShot({
              blob,
              objectUrl: URL.createObjectURL(blob),
              width: canvas.width,
              height: canvas.height,
              title: tab?.title || 'region',
              url: tab?.url || '',
              mode: 'region',
            });
            onToast(`Captured ${crop.width} × ${crop.height}px region`);
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Region capture failed.');
          } finally {
            setBusyMode(null);
          }
        })();
      }
    };

    api.runtime.onMessage.addListener(listener);
    return () => api.runtime.onMessage.removeListener(listener);
  }, [onToast, updateShot]);

  // Handle triggers dispatched from Command Palette
  useEffect(() => {
    if (externalModeTrigger.nonce > 0 && externalModeTrigger.mode) {
      const mode = externalModeTrigger.mode;
      // The palette click handler already called permissions.request while the
      // user gesture was active; await that promise here instead of asking
      // again from this effect.
      const permission = externalModeTrigger.permission;
      onConsumeExternalTrigger();
      if (!isExtensionContext()) {
        setError('Screenshots require running inside Chrome, Edge, or Firefox.');
        return;
      }
      const perm = permission ?? requestAllUrlsPermissionSync();
      if (mode === 'visible') captureVisibleWithPerm(perm);
      else if (mode === 'fullpage') captureFullPageWithPerm(perm);
    }
  }, [externalModeTrigger, onConsumeExternalTrigger, captureVisibleWithPerm, captureFullPageWithPerm]);

  const handleVisibleClick = () => {
    if (!isExtensionContext()) {
      setError('Screenshots require running inside Chrome, Edge, or Firefox.');
      return;
    }
    captureVisibleWithPerm(requestAllUrlsPermissionSync());
  };

  const handleFullPageClick = () => {
    if (!isExtensionContext()) {
      setError('Full-page capture requires running inside Chrome, Edge, or Firefox.');
      return;
    }
    captureFullPageWithPerm(requestAllUrlsPermissionSync());
  };

  const handleRegionClick = () => {
    setError(null);
    if (busyMode === 'region') {
      const tabId = selectorTabIdRef.current;
      selectorTabIdRef.current = null;
      setBusyMode(null);
      if (tabId !== null) {
        void getExtensionApi()?.tabs.sendMessage(tabId, {
          type: 'DEVSIDE_STOP_REGION_SELECT',
        } satisfies RuntimeMessage).catch(() => {});
      }
      return;
    }

    if (!isExtensionContext()) {
      setError('Region selection requires running inside Chrome, Edge, or Firefox.');
      return;
    }

    const permPromise = requestAllUrlsPermissionSync();
    setBusyMode('region');

    void (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          setError('Site access permission is required to select a region on the page.');
          setBusyMode(null);
          return;
        }
        const api = getExtensionApi();
        const tab = await getActiveTab();
        if (!api || tab?.id === undefined) {
          setError('No active tab found.');
          setBusyMode(null);
          return;
        }
        if (isRestrictedUrl(tab.url)) {
          setError('Cannot select regions on restricted browser pages.');
          setBusyMode(null);
          return;
        }
        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['screenshot-selector.js'],
        });
        selectorTabIdRef.current = tab.id;
        // Tell the injected selector which tab it belongs to so its selection
        // message can be matched against the active tab at capture time.
        void api.tabs
          .sendMessage(tab.id, {
            type: 'DEVSIDE_INIT_REGION_SELECT',
            tabId: tab.id,
          } satisfies RuntimeMessage)
          .catch(() => {});
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to start region selector.');
        setBusyMode(null);
      }
    })();
  };

  const handleCopyPng = async () => {
    if (!shot) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': shot.blob })]);
      setCopiedImg(true);
      onToast('Copied PNG image to clipboard');
      window.setTimeout(() => setCopiedImg(false), 1500);
    } catch {
      setError('Browser blocked clipboard image write. Use Download or Open Editor instead.');
    }
  };

  const handleDownload = async () => {
    if (!shot) return;
    try {
      let downloadBlob = shot.blob;
      if (format === 'webp') {
        const img = await loadImage(shot.objectUrl);
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        c.getContext('2d')?.drawImage(img, 0, 0);
        downloadBlob = await canvasToBlob(c, 'image/webp', 0.92);
      }
      const slug = shot.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'capture';
      const url = URL.createObjectURL(downloadBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `devside-${shot.mode}-${slug}.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast(`Downloaded .${format.toUpperCase()}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed.');
    }
  };

  const handleOpenEditor = async () => {
    if (!shot) return;
    try {
      await saveScreenshotToDb({
        id: 'latest',
        blob: shot.blob,
        width: shot.width,
        height: shot.height,
        title: shot.title,
        url: shot.url,
        mode: shot.mode,
        createdAt: Date.now(),
      });
      const api = getExtensionApi();
      if (api?.tabs?.create && api.runtime?.getURL) {
        await api.tabs.create({ url: api.runtime.getURL('editor.html') });
      } else {
        window.open('/editor.html', '_blank');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open full-tab annotator.');
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Capture Mode Buttons (Firefox Take Screenshot style) */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={handleVisibleClick}
          disabled={busyMode !== null}
          className="flex flex-col items-center gap-1 rounded-xl border border-slate-300 bg-white px-2 py-2.5 text-xs font-semibold text-slate-800 hover:border-cyan-500 hover:bg-cyan-50/40 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-cyan-500/60 dark:hover:bg-cyan-950/30"
        >
          <Camera className="h-4 w-4 text-cyan-500" />
          <span className="text-[11px]">Visible</span>
        </button>

        <button
          type="button"
          onClick={handleFullPageClick}
          disabled={busyMode !== null}
          className="flex flex-col items-center gap-1 rounded-xl border border-cyan-500/50 bg-cyan-600 px-2 py-2.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
        >
          <Maximize2 className="h-4 w-4" />
          <span className="text-[11px]">Full Page</span>
        </button>

        <button
          type="button"
          onClick={handleRegionClick}
          disabled={busyMode !== null && busyMode !== 'region'}
          className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-2.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
            busyMode === 'region'
              ? 'border-rose-500 bg-rose-600 text-white hover:bg-rose-500'
              : 'border-slate-300 bg-white text-slate-800 hover:border-cyan-500 hover:bg-cyan-50/40 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-cyan-500/60 dark:hover:bg-cyan-950/30'
          }`}
        >
          {busyMode === 'region' ? <X className="h-4 w-4" /> : <Crop className="h-4 w-4 text-indigo-500" />}
          <span className="text-[11px]">{busyMode === 'region' ? 'Cancel' : 'Region'}</span>
        </button>
      </div>

      {/* Busy / Progress Banner */}
      {busyMode === 'fullpage' && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/10 p-2.5 text-xs text-cyan-900 dark:text-cyan-100">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              {progress
                ? `Stitching slice ${progress.current}/${progress.total}…`
                : 'Preparing full-page capture…'}
            </span>
            <button
              type="button"
              onClick={() => {
                cancelRef.current = true;
              }}
              className="rounded bg-rose-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-rose-500"
            >
              Cancel
            </button>
          </div>
          {progress && progress.total > 0 && (
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-300 dark:bg-slate-800">
              <div
                className="h-full bg-cyan-500 transition-all"
                style={{ width: `${Math.round((progress.current / progress.total) * 100)}%` }}
              />
            </div>
          )}
        </div>
      )}

      {busyMode === 'region' && (
        <div className="rounded-lg border border-indigo-500/40 bg-indigo-500/10 px-2.5 py-2 text-[11px] text-indigo-900 dark:text-indigo-200">
          Click any element on the webpage to snap-capture it, or drag a custom rectangle. Press{' '}
          <kbd className="rounded bg-slate-800 px-1 text-white">Esc</kbd> to cancel.
        </div>
      )}

      {error && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Preview Card */}
      {shot ? (
        <div className="flex flex-col gap-2.5 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="truncate font-semibold text-slate-700 dark:text-slate-200">
              {shot.width} × {shot.height}px
            </span>
            <span className="shrink-0 font-mono text-slate-500">{formatBytes(shot.blob.size)}</span>
          </div>

          <div className="dev-scroll max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-100 p-1 dark:border-slate-800 dark:bg-slate-950">
            <img
              src={shot.objectUrl}
              alt="Captured screenshot preview"
              className="mx-auto block max-w-full rounded"
            />
          </div>

          <button
            type="button"
            onClick={() => void handleOpenEditor()}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500"
          >
            <Pencil className="h-3.5 w-3.5" />
            Annotate, Blur / Redact &amp; Crop (Full Tab)
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyPng()}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {copiedImg ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedImg ? 'Copied!' : 'Copy PNG'}
            </button>

            <select
              aria-label="Download format"
              value={format}
              onChange={(e) => setFormat(e.target.value as 'png' | 'webp')}
              className="rounded-lg border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs uppercase text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="png">PNG</option>
              <option value="webp">WebP</option>
            </select>

            <button
              type="button"
              onClick={() => void handleDownload()}
              className="inline-flex items-center justify-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-cyan-500"
            >
              <Download className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/50 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
          Choose <strong>Visible</strong>, <strong>Full Page</strong> (auto-scroll stitch with fixed header handling), or <strong>Region</strong> (click an element or drag a box). Then copy, download, or open the full-tab Annotator to draw arrows and blur secrets.
        </div>
      )}
    </div>
  );
}
