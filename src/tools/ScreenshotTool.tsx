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
import {
  buildOverlaySamplePoints,
  clampCropRect,
  computeContainerRegionSlices,
  computeFullPageSlices,
  formatBytes,
  type PixelRect,
} from '../utils/screenshot';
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

          // Step 1: Prepare page & measure scroll target (window or dominant SPA inner scroller)
          const [{ result: metrics }] = await api.scripting.executeScript({
            target: { tabId },
            func: () => {
              const docEl = document.documentElement;
              const body = document.body;
              const getParent = (el: Element): Element | null => {
                if (el.parentElement) return el.parentElement;
                const root = el.getRootNode();
                return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && root.host ? root.host : null;
              };
              const hasBounds = (el: HTMLElement): DOMRect | null => {
                const r = el.getBoundingClientRect();
                const minW = Math.min(240, window.innerWidth * 0.25);
                const minH = Math.min(220, window.innerHeight * 0.3);
                if (r.width < minW || r.height < minH) return null;
                const visW = Math.min(window.innerWidth, r.right) - Math.max(0, r.left);
                const visH = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
                return visW >= minW && visH >= minH ? r : null;
              };
              let best: HTMLElement | null = null;
              let bestArea = 0;
              let bestScrollH = 0;
              if (body) {
                const stack: Element[] = [body];
                let scanned = 0;
                while (stack.length > 0 && scanned < 3500) {
                  const node = stack.pop()!;
                  scanned++;
                  const tag = node.tagName;
                  if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
                  if (node instanceof HTMLElement && node !== docEl && node !== body && node.scrollHeight > node.clientHeight + 20) {
                    const cs = window.getComputedStyle(node);
                    const ov = cs.overflowY;
                    if (
                      cs.display !== 'none' &&
                      cs.visibility !== 'hidden' &&
                      (ov === 'auto' || ov === 'scroll' || ov === 'overlay')
                    ) {
                      const r = hasBounds(node);
                      if (r) {
                        const visW = Math.min(window.innerWidth, r.right) - Math.max(0, r.left);
                        const visH = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
                        const area = visW * visH;
                        if (area > bestArea || (area === bestArea && node.scrollHeight > bestScrollH)) {
                          best = node;
                          bestArea = area;
                          bestScrollH = node.scrollHeight;
                        }
                      }
                    }
                  }
                  for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
                  if (node.shadowRoot) {
                    for (let i = node.shadowRoot.children.length - 1; i >= 0; i--) stack.push(node.shadowRoot.children[i]);
                  }
                }
              }

              const docMaxScrollY = Math.max(0, Math.max(docEl.scrollHeight, body?.scrollHeight ?? 0) - window.innerHeight);
              let scrollEl: HTMLElement | null = null;
              if (best) {
                if (docMaxScrollY <= 24) {
                  scrollEl = best;
                } else {
                  const br = best.getBoundingClientRect();
                  const bMax = best.scrollHeight - best.clientHeight;
                  if (br.height >= window.innerHeight * 0.5 && br.width >= window.innerWidth * 0.4 && bMax > Math.max(200, docMaxScrollY * 3)) {
                    scrollEl = best;
                  }
                }
              }

              const origScrollX = scrollEl ? scrollEl.scrollLeft : window.scrollX;
              const origScrollY = scrollEl ? scrollEl.scrollTop : window.scrollY;
              let prevScrollBehavior = '';
              if (scrollEl) {
                prevScrollBehavior = scrollEl.style.scrollBehavior;
                scrollEl.setAttribute('data-devside-scroll-target', '1');
                scrollEl.style.scrollBehavior = 'auto';
              }

              const st = document.createElement('style');
              st.id = '__devside-shot-prep';
              st.textContent = `
                html, body, [data-devside-scroll-target] { scroll-behavior: auto !important; scrollbar-width: none !important; }
                html::-webkit-scrollbar, body::-webkit-scrollbar, [data-devside-scroll-target]::-webkit-scrollbar { display: none !important; }
              `;
              document.head.appendChild(st);

              type SavedStyle = { vis: string; visPrio: string; op: string; opPrio: string };
              (window as unknown as Record<string, unknown>).__devSideShotState = {
                scrollEl,
                prevScrollBehavior,
                hidden: new Map<HTMLElement, SavedStyle>(),
                getParent,
              };

              if (scrollEl) {
                const sr = scrollEl.getBoundingClientRect();
                const portLeft = Math.max(0, Math.round(sr.left));
                const portTop = Math.max(0, Math.round(sr.top));
                const portRight = Math.max(portLeft + 1, Math.min(window.innerWidth, Math.round(sr.right)));
                const portBottom = Math.max(portTop + 1, Math.min(window.innerHeight, Math.round(sr.bottom)));
                const maxScrollY = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
                return {
                  isElement: true,
                  viewportWidth: window.innerWidth,
                  viewportHeight: window.innerHeight,
                  portLeft,
                  portTop,
                  portRight,
                  portBottom,
                  maxScrollY,
                  contentHeight: Math.max(portTop + 1, portBottom + maxScrollY),
                  origScrollX,
                  origScrollY,
                };
              }

              const contentHeight = Math.max(body?.scrollHeight ?? 0, docEl.scrollHeight, window.innerHeight);
              return {
                isElement: false,
                viewportWidth: window.innerWidth,
                viewportHeight: window.innerHeight,
                portLeft: 0,
                portTop: 0,
                portRight: window.innerWidth,
                portBottom: window.innerHeight,
                maxScrollY: Math.max(0, contentHeight - window.innerHeight),
                contentHeight,
                origScrollX,
                origScrollY,
              };
            },
          });

          if (!metrics) throw new Error('Could not read page scroll dimensions.');
          origX = metrics.origScrollX;
          origY = metrics.origScrollY;

          const plan = metrics.isElement
            ? computeContainerRegionSlices({
                regionY: metrics.portTop,
                regionHeight: Math.max(1, metrics.portBottom - metrics.portTop + metrics.maxScrollY),
                viewportHeight: metrics.viewportHeight,
                portTop: metrics.portTop,
                portBottom: metrics.portBottom,
                maxScrollY: metrics.maxScrollY,
              })
            : computeFullPageSlices(metrics.contentHeight, metrics.viewportHeight);
          const samplePoints = buildOverlaySamplePoints(
            metrics.portLeft,
            metrics.portTop,
            metrics.portRight,
            metrics.portBottom,
          );
          setProgress({ current: 0, total: plan.slices.length });

          let stitchCanvas: HTMLCanvasElement | null = null;
          let stitchCtx: CanvasRenderingContext2D | null = null;
          let scaleX = 1;
          let scaleY = 1;
          let cropX = 0;
          let cropWidth = 0;
          let didBaseScan = false;
          let didTopScan = false;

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

            await api.scripting.executeScript({
              target: { tabId },
              args: [slice.scrollY],
              func: (targetY: number) => {
                const st = (window as unknown as { __devSideShotState?: { scrollEl: HTMLElement | null } })
                  .__devSideShotState;
                const sc = st?.scrollEl;
                if (sc && sc.isConnected) {
                  if (typeof sc.scrollTo === 'function') {
                    sc.scrollTo({ left: 0, top: targetY, behavior: 'instant' as ScrollBehavior });
                  } else {
                    sc.scrollTop = targetY;
                  }
                } else {
                  window.scrollTo({ left: 0, top: targetY, behavior: 'instant' as ScrollBehavior });
                }
              },
            });

            // Respect Chrome/Edge MAX_CAPTURE_VISIBLE_TAB_CALLS_PER_SECOND (2/sec)
            await sleep(i === 0 ? 180 : 560);
            if (cancelRef.current) return;

            const includeTop = metrics.isElement || slice.scrollY > 0;
            const runFullDomScan = !didBaseScan || (includeTop && !didTopScan);
            didBaseScan = true;
            if (includeTop) didTopScan = true;

            await api.scripting.executeScript({
              target: { tabId },
              args: [
                includeTop,
                runFullDomScan,
                samplePoints,
                metrics.portLeft,
                metrics.portTop,
                metrics.portRight,
                metrics.portBottom,
              ],
              func: (
                shouldIncludeTop: boolean,
                shouldRunDomScan: boolean,
                pts: Array<{ x: number; y: number }>,
                portLeft: number,
                portTop: number,
                portRight: number,
                portBottom: number,
              ) => {
                type SavedStyle = { vis: string; visPrio: string; op: string; opPrio: string };
                const shotState = (
                  window as unknown as {
                    __devSideShotState?: {
                      scrollEl: HTMLElement | null;
                      hidden: Map<HTMLElement, SavedStyle>;
                    };
                  }
                ).__devSideShotState;
                const scrollEl = shotState?.scrollEl && shotState.scrollEl.isConnected ? shotState.scrollEl : null;
                const hidden = shotState?.hidden ?? new Map<HTMLElement, SavedStyle>();
                const portH = Math.max(1, portBottom - portTop);
                const bandBottomLimit = portTop + Math.min(180, portH * 0.28);

                const getParent = (el: Element): Element | null => {
                  if (el.parentElement) return el.parentElement;
                  const root = el.getRootNode();
                  return typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && root.host ? root.host : null;
                };
                const contains = (anc: Element, desc: Element): boolean => {
                  let cur: Element | null = desc;
                  while (cur) {
                    if (cur === anc) return true;
                    cur = getParent(cur);
                  }
                  return false;
                };
                const isTopBand = (r: { top: number; bottom: number }) =>
                  r.top <= portTop + 48 && r.bottom <= bandBottomLimit;
                const overlaps = (r: { left: number; top: number; right: number; bottom: number }, mw = 16, mh = 12) =>
                  Math.min(r.right, portRight) - Math.max(r.left, portLeft) >= mw &&
                  Math.min(r.bottom, portBottom) - Math.max(r.top, portTop) >= mh;
                const hideEl = (el: HTMLElement) => {
                  if (
                    el === document.documentElement ||
                    el === document.body ||
                    hidden.has(el) ||
                    (scrollEl && (el === scrollEl || contains(el, scrollEl)))
                  ) {
                    return;
                  }
                  hidden.set(el, {
                    vis: el.style.getPropertyValue('visibility'),
                    visPrio: el.style.getPropertyPriority('visibility'),
                    op: el.style.getPropertyValue('opacity'),
                    opPrio: el.style.getPropertyPriority('opacity'),
                  });
                  el.style.setProperty('visibility', 'hidden', 'important');
                  el.style.setProperty('opacity', '0', 'important');
                };

                const deepElements = (x: number, y: number): Element[] => {
                  const res: Element[] = [];
                  const seen = new Set<Element>();
                  const visit = (els: Element[], d: number) => {
                    if (d > 10) return;
                    for (const el of els) {
                      if (seen.has(el)) continue;
                      seen.add(el);
                      res.push(el);
                      if (el.shadowRoot) visit(el.shadowRoot.elementsFromPoint(x, y), d + 1);
                    }
                  };
                  visit(document.elementsFromPoint(x, y), 0);
                  return res;
                };

                for (const pt of pts) {
                  const stack = deepElements(pt.x, pt.y);
                  if (scrollEl) {
                    for (const el of stack) {
                      if (el === scrollEl) break;
                      if (el === document.body || el === document.documentElement) continue;
                      if (!contains(scrollEl, el) && !contains(el, scrollEl)) {
                        let start: Element | null = el;
                        while (start && !(start instanceof HTMLElement)) start = getParent(start);
                        if (!start || start === document.body || start === document.documentElement) continue;
                        let rootEl: HTMLElement = start;
                        let cur = getParent(rootEl);
                        while (cur && cur !== document.body && cur !== document.documentElement) {
                          if (cur === scrollEl || contains(cur, scrollEl)) break;
                          if (cur instanceof HTMLElement) {
                            const cr = cur.getBoundingClientRect();
                            const pos = window.getComputedStyle(cur).position;
                            if (cr.height < portH * 0.72 || ((pos === 'fixed' || pos === 'sticky' || pos === 'absolute') && cr.height < portH * 0.85)) {
                              rootEl = cur;
                            } else {
                              break;
                            }
                          }
                          cur = getParent(cur);
                        }
                        const rr = rootEl.getBoundingClientRect();
                        if (rr.height < portH * 0.85 && (shouldIncludeTop || !isTopBand(rr))) hideEl(rootEl);
                      } else if (contains(scrollEl, el)) {
                        let cur: Element | null = el;
                        while (cur && cur !== scrollEl) {
                          if (cur instanceof HTMLElement) {
                            const pos = window.getComputedStyle(cur).position;
                            if (pos === 'fixed' || pos === 'sticky') {
                              const cr = cur.getBoundingClientRect();
                              if (cr.height < portH * 0.72 && (shouldIncludeTop || !isTopBand(cr))) hideEl(cur);
                            }
                          }
                          cur = getParent(cur);
                        }
                      }
                    }
                  } else {
                    for (const el of stack) {
                      if (el === document.body || el === document.documentElement) continue;
                      let cur: Element | null = el;
                      while (cur && cur !== document.body && cur !== document.documentElement) {
                        if (cur instanceof HTMLElement) {
                          const pos = window.getComputedStyle(cur).position;
                          if (pos === 'fixed' || pos === 'sticky') {
                            const cr = cur.getBoundingClientRect();
                            if (cr.height < window.innerHeight * 0.78 && (shouldIncludeTop || !isTopBand(cr))) hideEl(cur);
                          }
                        }
                        cur = getParent(cur);
                      }
                    }
                  }
                }

                if (scrollEl) {
                  let cur: Element | null = scrollEl;
                  for (let lvl = 0; lvl < 6 && cur; lvl++) {
                    const parent = getParent(cur);
                    if (!parent || parent === document.body || parent === document.documentElement) break;
                    for (let j = 0; j < parent.children.length; j++) {
                      const sib = parent.children[j];
                      if (sib === cur || !(sib instanceof HTMLElement) || hidden.has(sib) || contains(sib, scrollEl)) continue;
                      const cs = window.getComputedStyle(sib);
                      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
                      const sr = sib.getBoundingClientRect();
                      if (!overlaps(sr, 16, 12)) continue;
                      if (sr.height < portH * 0.75) {
                        if (shouldIncludeTop || !isTopBand(sr)) hideEl(sib);
                      } else {
                        const inspectChildren = (c: HTMLElement, d: number) => {
                          if (d > 2) return;
                          for (let k = 0; k < c.children.length; k++) {
                            const ch = c.children[k];
                            if (!(ch instanceof HTMLElement) || hidden.has(ch)) continue;
                            const ccs = window.getComputedStyle(ch);
                            if (ccs.display === 'none' || ccs.visibility === 'hidden') continue;
                            const cr = ch.getBoundingClientRect();
                            if (!overlaps(cr, 16, 12)) continue;
                            if (cr.height < portH * 0.75) {
                              if (shouldIncludeTop || !isTopBand(cr)) hideEl(ch);
                            } else {
                              inspectChildren(ch, d + 1);
                            }
                          }
                        };
                        inspectChildren(sib, 1);
                      }
                    }
                    cur = parent;
                  }
                }

                if (shouldRunDomScan && document.body) {
                  const domStack: Element[] = [document.body];
                  let scanned = 0;
                  while (domStack.length > 0 && scanned < 8000) {
                    const node = domStack.pop()!;
                    scanned++;
                    const tag = node.tagName;
                    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
                    if (node instanceof HTMLElement && !hidden.has(node) && !(scrollEl && (node === scrollEl || contains(node, scrollEl)))) {
                      const pos = window.getComputedStyle(node).position;
                      if (pos === 'fixed' || pos === 'sticky') {
                        const nr = node.getBoundingClientRect();
                        if (nr.height < window.innerHeight * 0.75 && overlaps(nr, 8, 8) && (shouldIncludeTop || !isTopBand(nr))) {
                          hideEl(node);
                        }
                      }
                    }
                    for (let j = node.children.length - 1; j >= 0; j--) domStack.push(node.children[j]);
                    if (node.shadowRoot) {
                      for (let j = node.shadowRoot.children.length - 1; j >= 0; j--) domStack.push(node.shadowRoot.children[j]);
                    }
                  }
                }
              },
            });

            await sleep(40);
            if (cancelRef.current) return;

            const activeTabBeforeCapture = await getActiveTab();
            if (activeTabBeforeCapture?.id !== tabId) {
              throw new Error('Active tab changed during full-page capture.');
            }
            const dataUrl = await captureTabDataUrl(tabId, tabWindowId);
            const img = await loadImage(dataUrl);

            if (!stitchCanvas) {
              scaleX = img.naturalWidth / Math.max(1, metrics.viewportWidth);
              scaleY = img.naturalHeight / Math.max(1, metrics.viewportHeight);
              if (metrics.isElement) {
                cropX = Math.max(0, Math.min(img.naturalWidth - 1, Math.round(metrics.portLeft * scaleX)));
                cropWidth = Math.max(
                  1,
                  Math.min(img.naturalWidth - cropX, Math.round((metrics.portRight - metrics.portLeft) * scaleX)),
                );
              } else {
                cropX = 0;
                cropWidth = img.naturalWidth;
              }
              stitchCanvas = document.createElement('canvas');
              stitchCanvas.width = cropWidth;
              stitchCanvas.height = Math.max(1, Math.round(plan.totalHeight * scaleY));
              stitchCtx = stitchCanvas.getContext('2d');
              if (!stitchCtx) throw new Error('Canvas 2D context unavailable.');
            }

            const sy = Math.round(slice.sourceY * scaleY);
            const sh = Math.max(1, Math.min(img.naturalHeight - sy, Math.round(slice.sliceHeight * scaleY)));
            const dy = Math.round(slice.destY * scaleY);
            stitchCtx!.drawImage(img, cropX, sy, cropWidth, sh, 0, dy, cropWidth, sh);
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
                  type SavedStyle = { vis: string; visPrio: string; op: string; opPrio: string };
                  const st = (
                    window as unknown as {
                      __devSideShotState?: {
                        scrollEl: HTMLElement | null;
                        prevScrollBehavior: string;
                        hidden: Map<HTMLElement, SavedStyle>;
                      };
                    }
                  ).__devSideShotState;
                  if (st?.hidden) {
                    st.hidden.forEach((saved, el) => {
                      if (!el.isConnected) return;
                      if (saved.vis) el.style.setProperty('visibility', saved.vis, saved.visPrio);
                      else el.style.removeProperty('visibility');
                      if (saved.op) el.style.setProperty('opacity', saved.op, saved.opPrio);
                      else el.style.removeProperty('opacity');
                    });
                    st.hidden.clear();
                  }
                  const sc = st?.scrollEl;
                  if (sc && sc.isConnected) {
                    sc.removeAttribute('data-devside-scroll-target');
                    sc.style.scrollBehavior = st?.prevScrollBehavior ?? '';
                    if (typeof sc.scrollTo === 'function') sc.scrollTo(x, y);
                    else {
                      sc.scrollLeft = x;
                      sc.scrollTop = y;
                    }
                  } else {
                    window.scrollTo(x, y);
                  }
                  delete (window as unknown as Record<string, unknown>).__devSideShotState;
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

  const handleTakeScreenshotOverlay = () => {
    setError(null);
    if (!isExtensionContext()) {
      setError('Take Screenshot overlay requires running inside Chrome, Edge, or Firefox.');
      return;
    }

    const permPromise = requestAllUrlsPermissionSync();

    void (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          setError('Site access permission is required to launch the screenshot overlay.');
          return;
        }
        const api = getExtensionApi();
        const tab = await getActiveTab();
        if (!api || tab?.id === undefined) {
          setError('No active tab found.');
          return;
        }
        if (isRestrictedUrl(tab.url)) {
          setError('Cannot launch screenshot overlay on restricted browser pages.');
          return;
        }
        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['take-screenshot.js'],
        });
        onToast('Take Screenshot overlay active on page', 'info');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to launch Take Screenshot overlay.');
      }
    })();
  };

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
      {/* Primary Firefox-Style Full-Page / Selection Overlay Launcher */}
      <button
        type="button"
        onClick={handleTakeScreenshotOverlay}
        disabled={busyMode !== null}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-indigo-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:from-cyan-500 hover:to-indigo-500 disabled:opacity-50"
      >
        <Crop className="h-3.5 w-3.5 shrink-0" />
        <span>Take Screenshot (Page Overlay · Alt+Shift+S)</span>
      </button>

      {/* Capture Mode Buttons (Side Panel Quick Capture) */}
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
