/**
 * Firefox-style "Take Screenshot" in-page overlay (Self-Contained IIFE).
 * Works directly on any webpage via right-click "Take Screenshot (DevSide)"
 * or Alt+Shift+S without opening the Side Panel:
 *   - Top-right quick bar: "Save full page", "Save visible", and "✕"
 *   - Simultaneous element hover highlight + click-and-drag region selection
 *   - 8 resize handles + drag-to-move + selection action bar (Cancel, Copy, Download, Annotate/Blur)
 *   - Centered Firefox-style Preview Modal for full-page & visible captures
 */
import type { RuntimeMessage } from './extension/types';
import {
  applySelectionDrag,
  buildOverlaySamplePoints,
  clampCropRect,
  computeContainerRegionSlices,
  computeFullPageSlices,
  formatBytes,
  isTopHeaderBand,
  rectsOverlapBy,
  type PixelRect,
  type ResizeHandle,
} from './utils/screenshot';

declare global {
  interface Window {
    __devSideTakeScreenshotCleanup?: () => void;
  }
}

(() => {
  if (typeof window.__devSideTakeScreenshotCleanup === 'function') {
    window.__devSideTakeScreenshotCleanup();
  }

  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  type OverlayMode = 'select' | 'locked' | 'capturing' | 'preview';

  interface ReadyCapture {
    blob: Blob;
    dataUrl: string;
    objectUrl: string;
    width: number;
    height: number;
    captureMode: 'visible' | 'fullpage' | 'region';
  }

  const host = document.createElement('div');
  host.id = '__devside-take-screenshot-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    * { box-sizing: border-box; font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif; }
    .backdrop {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.48);
      cursor: crosshair;
      user-select: none;
    }
    .backdrop.locked {
      background: transparent;
      cursor: default;
    }
    .selection {
      position: fixed;
      border: 2px solid #38bdf8;
      box-shadow: 0 0 0 99999px rgba(2, 6, 23, 0.52);
      border-radius: 2px;
      pointer-events: none;
      display: none;
    }
    .selection.locked {
      pointer-events: auto;
      cursor: move;
      border-style: dashed;
    }
    .handle {
      position: absolute;
      width: 10px;
      height: 10px;
      background: #ffffff;
      border: 2px solid #0284c7;
      border-radius: 50%;
      display: none;
      pointer-events: auto;
    }
    .selection.locked .handle { display: block; }
    .h-nw { left: -5px; top: -5px; cursor: nwse-resize; }
    .h-n  { left: 50%; top: -5px; margin-left: -5px; cursor: ns-resize; }
    .h-ne { right: -5px; top: -5px; cursor: nesw-resize; }
    .h-e  { right: -5px; top: 50%; margin-top: -5px; cursor: ew-resize; }
    .h-se { right: -5px; bottom: -5px; cursor: nwse-resize; }
    .h-s  { left: 50%; bottom: -5px; margin-left: -5px; cursor: ns-resize; }
    .h-sw { left: -5px; bottom: -5px; cursor: nesw-resize; }
    .h-w  { left: -5px; top: 50%; margin-top: -5px; cursor: ew-resize; }

    .dim {
      position: fixed;
      background: #0f172a;
      color: #38bdf8;
      border: 1px solid rgba(56, 189, 248, 0.5);
      border-radius: 5px;
      padding: 2px 7px;
      font: 600 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      pointer-events: none;
      display: none;
      white-space: nowrap;
      z-index: 3;
    }

    .topbar {
      position: fixed;
      top: 16px;
      right: 16px;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 12px;
      padding: 6px;
      display: flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.55);
      z-index: 10;
    }
    .hint-pill {
      position: fixed;
      top: 16px;
      left: 50%;
      transform: translateX(-50%);
      background: rgba(15, 23, 42, 0.94);
      color: #e2e8f0;
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 999px;
      padding: 6px 14px;
      font-size: 12px;
      font-weight: 500;
      pointer-events: none;
      box-shadow: 0 10px 26px rgba(0, 0, 0, 0.45);
      white-space: nowrap;
      z-index: 9;
    }

    .sel-actions {
      position: fixed;
      background: #0f172a;
      border: 1px solid rgba(148, 163, 184, 0.35);
      border-radius: 10px;
      padding: 5px;
      display: none;
      align-items: center;
      gap: 6px;
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.55);
      z-index: 10;
    }

    button {
      appearance: none;
      border: 1px solid #334155;
      background: #1e293b;
      color: #f8fafc;
      border-radius: 8px;
      padding: 7px 11px;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      transition: background 0.12s ease, border-color 0.12s ease;
      white-space: nowrap;
    }
    button:hover { background: #334155; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    button.primary { background: #0284c7; border-color: #0ea5e9; color: #ffffff; }
    button.primary:hover { background: #0ea5e9; }
    button.indigo { background: #4f46e5; border-color: #6366f1; color: #ffffff; }
    button.indigo:hover { background: #6366f1; }
    button.danger { background: #9f1239; border-color: #e11d48; color: #ffffff; }
    button.danger:hover { background: #be123c; }
    button.icon-btn { padding: 7px 9px; }

    .progress-pill {
      position: fixed;
      top: 18px;
      left: 50%;
      transform: translateX(-50%);
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.55);
      border-radius: 12px;
      padding: 8px 12px;
      display: none;
      align-items: center;
      gap: 10px;
      font-size: 12px;
      font-weight: 600;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.55);
      z-index: 20;
    }

    .modal-wrap {
      position: fixed;
      inset: 0;
      background: rgba(2, 6, 23, 0.78);
      backdrop-filter: blur(3px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 24px;
      z-index: 30;
    }
    .modal {
      width: min(92vw, 940px);
      max-height: 90vh;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 14px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.65);
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .modal-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 12px 16px;
      border-bottom: 1px solid #1e293b;
      background: #0b1120;
    }
    .modal-title { font-size: 14px; font-weight: 700; color: #f8fafc; }
    .modal-meta {
      font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      color: #94a3b8;
      margin-top: 2px;
    }
    .modal-body {
      flex: 1;
      overflow: auto;
      padding: 16px;
      background: #020617;
      display: flex;
      justify-content: center;
      align-items: flex-start;
    }
    .modal-body img {
      max-width: 100%;
      height: auto;
      border-radius: 6px;
      border: 1px solid #1e293b;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
    }
    .modal-foot {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 16px;
      border-top: 1px solid #1e293b;
      background: #0b1120;
    }
    .status-text {
      font-size: 12px;
      color: #38bdf8;
    }
    .status-text.err { color: #fb7185; }
  `;

  // DOM Elements inside Shadow DOM
  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';

  const selection = document.createElement('div');
  selection.className = 'selection';

  const HANDLE_DEFS: ResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
  for (const h of HANDLE_DEFS) {
    const dot = document.createElement('div');
    dot.className = `handle h-${h}`;
    dot.dataset.handle = h;
    selection.appendChild(dot);
  }

  const dim = document.createElement('div');
  dim.className = 'dim';

  const hintPill = document.createElement('div');
  hintPill.className = 'hint-pill';
  hintPill.textContent = 'Drag (scrolls automatically) or click an element · Esc to cancel';

  const topbar = document.createElement('div');
  topbar.className = 'topbar';
  const btnFullPage = document.createElement('button');
  btnFullPage.type = 'button';
  btnFullPage.className = 'primary';
  btnFullPage.textContent = 'Save full page';
  const btnVisible = document.createElement('button');
  btnVisible.type = 'button';
  btnVisible.textContent = 'Save visible';
  const btnCloseTop = document.createElement('button');
  btnCloseTop.type = 'button';
  btnCloseTop.className = 'icon-btn';
  btnCloseTop.title = 'Close Take Screenshot (Esc)';
  btnCloseTop.textContent = '✕';
  topbar.append(btnFullPage, btnVisible, btnCloseTop);

  // Selection floating action bar
  const selActions = document.createElement('div');
  selActions.className = 'sel-actions';
  const btnSelCancel = document.createElement('button');
  btnSelCancel.type = 'button';
  btnSelCancel.className = 'icon-btn';
  btnSelCancel.title = 'Clear selection';
  btnSelCancel.textContent = '✕';
  const btnSelAnnotate = document.createElement('button');
  btnSelAnnotate.type = 'button';
  btnSelAnnotate.className = 'indigo';
  btnSelAnnotate.textContent = 'Annotate / Blur';
  const btnSelCopy = document.createElement('button');
  btnSelCopy.type = 'button';
  btnSelCopy.textContent = 'Copy';
  const btnSelDownload = document.createElement('button');
  btnSelDownload.type = 'button';
  btnSelDownload.className = 'primary';
  btnSelDownload.textContent = 'Download';
  selActions.append(btnSelCancel, btnSelAnnotate, btnSelCopy, btnSelDownload);

  // Progress pill for full-page stitching
  const progressPill = document.createElement('div');
  progressPill.className = 'progress-pill';
  const progressText = document.createElement('span');
  progressText.textContent = 'Capturing full page…';
  const btnProgressCancel = document.createElement('button');
  btnProgressCancel.type = 'button';
  btnProgressCancel.className = 'danger';
  btnProgressCancel.textContent = 'Cancel';
  progressPill.append(progressText, btnProgressCancel);

  // Preview modal for full-page / visible capture
  const modalWrap = document.createElement('div');
  modalWrap.className = 'modal-wrap';
  const modal = document.createElement('div');
  modal.className = 'modal';
  const modalHead = document.createElement('div');
  modalHead.className = 'modal-head';
  const modalTitleWrap = document.createElement('div');
  const modalTitle = document.createElement('div');
  modalTitle.className = 'modal-title';
  modalTitle.textContent = 'Screenshot Preview';
  const modalMeta = document.createElement('div');
  modalMeta.className = 'modal-meta';
  modalTitleWrap.append(modalTitle, modalMeta);
  const btnModalClose = document.createElement('button');
  btnModalClose.type = 'button';
  btnModalClose.className = 'icon-btn';
  btnModalClose.title = 'Close (Esc)';
  btnModalClose.textContent = '✕';
  modalHead.append(modalTitleWrap, btnModalClose);

  const modalBody = document.createElement('div');
  modalBody.className = 'modal-body';
  const modalImg = document.createElement('img');
  modalImg.alt = 'Captured screenshot preview';
  modalBody.appendChild(modalImg);

  const modalFoot = document.createElement('div');
  modalFoot.className = 'modal-foot';
  const statusText = document.createElement('span');
  statusText.className = 'status-text';
  const modalBtns = document.createElement('div');
  modalBtns.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
  const btnModalAnnotate = document.createElement('button');
  btnModalAnnotate.type = 'button';
  btnModalAnnotate.className = 'indigo';
  btnModalAnnotate.textContent = 'Annotate / Blur';
  const btnModalCopy = document.createElement('button');
  btnModalCopy.type = 'button';
  btnModalCopy.textContent = 'Copy';
  const btnModalDownload = document.createElement('button');
  btnModalDownload.type = 'button';
  btnModalDownload.className = 'primary';
  btnModalDownload.textContent = 'Download';
  modalBtns.append(btnModalAnnotate, btnModalCopy, btnModalDownload);
  modalFoot.append(statusText, modalBtns);

  modal.append(modalHead, modalBody, modalFoot);
  modalWrap.appendChild(modal);

  shadow.append(style, backdrop, selection, dim, hintPill, topbar, selActions, progressPill, modalWrap);
  document.documentElement.appendChild(host);

  let mode: OverlayMode = 'select';
  let currentRect: PixelRect = { x: 0, y: 0, width: 0, height: 0 };
  let hoveredRect: PixelRect | null = null;
  let dragKind: 'create' | ResizeHandle | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginRect: PixelRect = { x: 0, y: 0, width: 0, height: 0 };
  let lastClientX = 0;
  let lastClientY = 0;
  let rafId: number | null = null;
  let cancelFullPage = false;
  let previewCapture: ReadyCapture | null = null;

  const EDGE_SCROLL_ZONE = 60;
  const MIN_EDGE_SCROLL = 8;
  const MAX_EDGE_SCROLL = 28;

  type ScrollTarget = { kind: 'window' } | { kind: 'element'; el: HTMLElement };

  interface ScrollMetrics {
    scrollX: number;
    scrollY: number;
    maxScrollX: number;
    maxScrollY: number;
    contentWidth: number;
    contentHeight: number;
    portLeft: number;
    portTop: number;
    portRight: number;
    portBottom: number;
  }

  let activeScrollTarget: ScrollTarget = { kind: 'window' };

  function deepElementFromPoint(clientX: number, clientY: number): Element | null {
    let el: Element | null = document.elementFromPoint(clientX, clientY);
    let depth = 0;
    while (el && el.shadowRoot && depth < 12) {
      const inner = el.shadowRoot.elementFromPoint(clientX, clientY);
      if (!inner || inner === el) break;
      el = inner;
      depth++;
    }
    return el;
  }

  function deepElementsFromPoint(clientX: number, clientY: number): Element[] {
    const result: Element[] = [];
    const seen = new Set<Element>();
    const visit = (elements: Element[], depth: number): void => {
      if (depth > 10) return;
      for (const el of elements) {
        if (seen.has(el)) continue;
        seen.add(el);
        result.push(el);
        if (el.shadowRoot) {
          visit(el.shadowRoot.elementsFromPoint(clientX, clientY), depth + 1);
        }
      }
    };
    visit(document.elementsFromPoint(clientX, clientY), 0);
    return result;
  }

  function getParentCrossShadow(el: Element): Element | null {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    if (typeof ShadowRoot !== 'undefined' && root instanceof ShadowRoot && root.host) {
      return root.host;
    }
    return null;
  }

  function containsCrossShadow(ancestor: Element, descendant: Element): boolean {
    let cur: Element | null = descendant;
    while (cur) {
      if (cur === ancestor) return true;
      cur = getParentCrossShadow(cur);
    }
    return false;
  }

  function isVerticallyScrollableElement(el: Element): el is HTMLElement {
    if (!(el instanceof HTMLElement)) return false;
    if (el === host || el === document.documentElement || el === document.body) return false;
    if (el.scrollHeight <= el.clientHeight + 20) return false;
    const cs = window.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const ov = cs.overflowY;
    return ov === 'auto' || ov === 'scroll' || ov === 'overlay';
  }

  function hasDominantScrollerBounds(el: HTMLElement): DOMRect | null {
    const r = el.getBoundingClientRect();
    const minW = Math.min(240, window.innerWidth * 0.25);
    const minH = Math.min(220, window.innerHeight * 0.3);
    if (r.width < minW || r.height < minH) return null;
    const visW = Math.min(window.innerWidth, r.right) - Math.max(0, r.left);
    const visH = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
    if (visW < minW || visH < minH) return null;
    return r;
  }

  function findScrollContainerAtPoint(clientX: number, clientY: number): HTMLElement | null {
    const prevDisplay = host.style.display;
    host.style.display = 'none';
    const hit = deepElementFromPoint(clientX, clientY);
    host.style.display = prevDisplay;

    let cur: Element | null = hit;
    while (cur) {
      if (isVerticallyScrollableElement(cur) && hasDominantScrollerBounds(cur)) {
        return cur;
      }
      cur = getParentCrossShadow(cur);
    }
    return null;
  }

  function findDominantScrollContainer(): HTMLElement | null {
    if (!document.body) return null;
    const stack: Element[] = [document.body];
    let scanned = 0;
    let best: HTMLElement | null = null;
    let bestArea = 0;
    let bestScrollH = 0;

    while (stack.length > 0 && scanned < 3500) {
      const el = stack.pop()!;
      scanned++;
      if (el === host) continue;
      const tag = el.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;

      if (isVerticallyScrollableElement(el)) {
        const r = hasDominantScrollerBounds(el);
        if (r) {
          const visW = Math.min(window.innerWidth, r.right) - Math.max(0, r.left);
          const visH = Math.min(window.innerHeight, r.bottom) - Math.max(0, r.top);
          const area = visW * visH;
          if (area > bestArea || (area === bestArea && el.scrollHeight > bestScrollH)) {
            best = el;
            bestArea = area;
            bestScrollH = el.scrollHeight;
          }
        }
      }

      const children = el.children;
      for (let i = children.length - 1; i >= 0; i--) {
        stack.push(children[i]);
      }
      if (el.shadowRoot) {
        const shadowChildren = el.shadowRoot.children;
        for (let i = shadowChildren.length - 1; i >= 0; i--) {
          stack.push(shadowChildren[i]);
        }
      }
    }

    return best;
  }

  function detectScrollTarget(clientX?: number, clientY?: number): ScrollTarget {
    const docEl = document.documentElement;
    const docMaxScrollY = Math.max(
      0,
      Math.max(docEl.scrollHeight, document.body?.scrollHeight ?? 0) - window.innerHeight,
    );
    const candidate =
      (clientX !== undefined && clientY !== undefined ? findScrollContainerAtPoint(clientX, clientY) : null) ??
      findDominantScrollContainer();

    if (!candidate) {
      return { kind: 'window' };
    }

    if (docMaxScrollY <= 24) {
      return { kind: 'element', el: candidate };
    }

    const r = candidate.getBoundingClientRect();
    const candidateMaxScroll = candidate.scrollHeight - candidate.clientHeight;
    if (
      r.height >= window.innerHeight * 0.5 &&
      r.width >= window.innerWidth * 0.4 &&
      candidateMaxScroll > Math.max(200, docMaxScrollY * 3)
    ) {
      return { kind: 'element', el: candidate };
    }

    return { kind: 'window' };
  }

  function setActiveScrollTarget(next: ScrollTarget): void {
    if (
      activeScrollTarget.kind === next.kind &&
      (next.kind === 'window' ||
        (activeScrollTarget.kind === 'element' && activeScrollTarget.el === next.el))
    ) {
      return;
    }
    if (activeScrollTarget.kind === 'element') {
      activeScrollTarget.el.removeEventListener('scroll', onWindowScroll);
    }
    activeScrollTarget = next;
    if (activeScrollTarget.kind === 'element') {
      activeScrollTarget.el.addEventListener('scroll', onWindowScroll, { passive: true });
    }
  }

  function getScrollMetrics(target: ScrollTarget): ScrollMetrics {
    if (target.kind === 'element' && target.el.isConnected) {
      const el = target.el;
      const r = el.getBoundingClientRect();
      const portLeft = Math.max(0, Math.round(r.left));
      const portTop = Math.max(0, Math.round(r.top));
      const portRight = Math.max(portLeft + 1, Math.min(window.innerWidth, Math.round(r.right)));
      const portBottom = Math.max(portTop + 1, Math.min(window.innerHeight, Math.round(r.bottom)));
      const scrollX = el.scrollLeft;
      const scrollY = el.scrollTop;
      const maxScrollX = Math.max(0, el.scrollWidth - el.clientWidth);
      const maxScrollY = Math.max(0, el.scrollHeight - el.clientHeight);
      return {
        scrollX,
        scrollY,
        maxScrollX,
        maxScrollY,
        // Content coordinates are relative to the scroll container's content box,
        // so they span the visible port plus whatever can be scrolled.
        contentWidth: portRight - portLeft + maxScrollX,
        contentHeight: portBottom - portTop + maxScrollY,
        portLeft,
        portTop,
        portRight,
        portBottom,
      };
    }

    const docEl = document.documentElement;
    const body = document.body;
    const contentWidth = Math.max(docEl.scrollWidth, body?.scrollWidth ?? 0, window.innerWidth);
    const contentHeight = Math.max(docEl.scrollHeight, body?.scrollHeight ?? 0, window.innerHeight);
    return {
      scrollX: window.scrollX,
      scrollY: window.scrollY,
      maxScrollX: Math.max(0, contentWidth - window.innerWidth),
      maxScrollY: Math.max(0, contentHeight - window.innerHeight),
      contentWidth,
      contentHeight,
      portLeft: 0,
      portTop: 0,
      portRight: window.innerWidth,
      portBottom: window.innerHeight,
    };
  }

  /**
   * Converts a viewport/client point into scroll-content coordinates for the
   * active target. Content coordinates are relative to the scrollable content
   * box, so they must account for the container's viewport offset (`portLeft`/
   * `portTop`) before the scroll offset is added.
   */
  function clientToContent(m: ScrollMetrics, clientX: number, clientY: number): { x: number; y: number } {
    return {
      x: Math.max(0, Math.min(m.contentWidth, clientX - m.portLeft + m.scrollX)),
      y: Math.max(0, Math.min(m.contentHeight, clientY - m.portTop + m.scrollY)),
    };
  }

  /** Converts scroll-content coordinates back into viewport/client coordinates. */
  function contentToViewport(m: ScrollMetrics, x: number, y: number): { x: number; y: number } {
    return { x: m.portLeft + x - m.scrollX, y: m.portTop + y - m.scrollY };
  }

  function scrollTargetBy(target: ScrollTarget, dx: number, dy: number): void {
    if (target.kind === 'window' || !target.el.isConnected) {
      window.scrollBy({ left: dx, top: dy, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const el = target.el;
    if (typeof el.scrollBy === 'function') {
      el.scrollBy({ left: dx, top: dy, behavior: 'instant' as ScrollBehavior });
    } else {
      el.scrollLeft += dx;
      el.scrollTop += dy;
    }
  }

  function scrollTargetTo(target: ScrollTarget, x: number, y: number): void {
    if (target.kind === 'window' || !target.el.isConnected) {
      window.scrollTo({ left: x, top: y, behavior: 'instant' as ScrollBehavior });
      return;
    }
    const el = target.el;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({ left: x, top: y, behavior: 'instant' as ScrollBehavior });
    } else {
      el.scrollLeft = x;
      el.scrollTop = y;
    }
  }

  function computeRangeEdgeScrollDelta(pos: number, rangeStart: number, rangeEnd: number): number {
    const startThreshold = Math.min(rangeStart + EDGE_SCROLL_ZONE, rangeStart + (rangeEnd - rangeStart) * 0.3);
    const endThreshold = Math.max(rangeEnd - EDGE_SCROLL_ZONE, rangeStart + (rangeEnd - rangeStart) * 0.7);
    if (pos < startThreshold) {
      const span = Math.max(1, startThreshold - rangeStart);
      const ratio = Math.min(1, (startThreshold - pos) / span);
      return -Math.round(MIN_EDGE_SCROLL + ratio * (MAX_EDGE_SCROLL - MIN_EDGE_SCROLL));
    }
    if (pos > endThreshold) {
      const span = Math.max(1, rangeEnd - endThreshold);
      const ratio = Math.min(1, (pos - endThreshold) / span);
      return Math.round(MIN_EDGE_SCROLL + ratio * (MAX_EDGE_SCROLL - MIN_EDGE_SCROLL));
    }
    return 0;
  }

  function sleep(ms: number): Promise<void> {
    return new Promise((r) => window.setTimeout(r, ms));
  }

  function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Failed to decode screenshot image.'));
      img.src = src;
    });
  }

  function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
    return new Promise((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed.'))), 'image/png');
    });
  }

  function revokePreview(): void {
    if (previewCapture) {
      URL.revokeObjectURL(previewCapture.objectUrl);
      previewCapture = null;
    }
  }

  function setStatus(msg: string, isError = false): void {
    statusText.textContent = msg;
    statusText.className = isError ? 'status-text err' : 'status-text';
  }

  async function waitTwoFrames(): Promise<void> {
    await new Promise<void>((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => r())));
  }

  async function requestVisibleTabDataUrl(): Promise<string> {
    const resp = (await ext?.runtime?.sendMessage({
      type: 'DEVSIDE_CAPTURE_TAB',
    } satisfies RuntimeMessage)) as { ok?: boolean; dataUrl?: string; error?: string } | undefined;
    if (!resp?.ok || !resp.dataUrl) {
      throw new Error(resp?.error ?? 'Unable to capture tab.');
    }
    return resp.dataUrl;
  }

  function renderSelectionUi(): void {
    const hasBox = currentRect.width >= 4 && currentRect.height >= 4;
    if (!hasBox || mode === 'capturing' || mode === 'preview') {
      selection.style.display = 'none';
      dim.style.display = 'none';
      selActions.style.display = 'none';
      return;
    }

    const m = getScrollMetrics(activeScrollTarget);
    const view = contentToViewport(m, currentRect.x, currentRect.y);
    const viewX = view.x;
    const viewY = view.y;
    const viewRight = viewX + currentRect.width;
    const viewBottom = viewY + currentRect.height;

    const visLeft = Math.max(0, viewX);
    const visRight = Math.min(window.innerWidth, viewRight);
    const visBottom = Math.min(window.innerHeight, viewBottom);

    selection.style.display = 'block';
    selection.classList.toggle('locked', mode === 'locked');
    selection.style.left = `${viewX}px`;
    selection.style.top = `${viewY}px`;
    selection.style.width = `${currentRect.width}px`;
    selection.style.height = `${currentRect.height}px`;

    dim.style.display = 'block';
    dim.textContent = `${Math.round(currentRect.width)} × ${Math.round(currentRect.height)} px`;
    dim.style.left = `${Math.min(window.innerWidth - 135, Math.max(8, visLeft))}px`;
    dim.style.top = `${Math.min(window.innerHeight - 30, Math.max(8, viewY - 25))}px`;

    if (mode === 'locked') {
      selActions.style.display = 'flex';
      const barRect = selActions.getBoundingClientRect();
      const barW = barRect.width || 310;
      const barH = barRect.height || 42;
      const anchorRight = visRight > 8 ? visRight : viewRight;
      const left = Math.max(8, Math.min(window.innerWidth - barW - 8, anchorRight - barW));
      const belowTop = viewBottom + 10;
      const aboveTop = viewY - barH - 10;
      const top =
        belowTop >= 8 && belowTop + barH <= window.innerHeight - 8
          ? belowTop
          : aboveTop >= 8 && aboveTop + barH <= window.innerHeight - 8
            ? aboveTop
            : Math.max(
                8,
                Math.min(window.innerHeight - barH - 8, (visBottom > 0 ? visBottom : window.innerHeight) - barH - 10),
              );
      selActions.style.left = `${left}px`;
      selActions.style.top = `${top}px`;
    } else {
      selActions.style.display = 'none';
    }
  }

  function setMode(next: OverlayMode): void {
    mode = next;
    backdrop.style.display = next === 'select' || next === 'locked' ? 'block' : 'none';
    backdrop.classList.toggle('locked', next === 'locked');
    topbar.style.display = next === 'select' || next === 'locked' ? 'flex' : 'none';
    hintPill.style.display = next === 'select' ? 'block' : 'none';
    progressPill.style.display = next === 'capturing' ? 'flex' : 'none';
    modalWrap.style.display = next === 'preview' ? 'flex' : 'none';
    renderSelectionUi();
  }

  function peekElementRect(clientX: number, clientY: number): PixelRect | null {
    const prevDisplay = host.style.display;
    host.style.display = 'none';
    const el = deepElementFromPoint(clientX, clientY);
    host.style.display = prevDisplay;
    if (!el || el === document.documentElement || el === document.body) return null;
    const r = el.getBoundingClientRect();
    const m = getScrollMetrics(activeScrollTarget);
    const content = clientToContent(m, r.left, r.top);
    const x = content.x;
    const y = content.y;
    const width = Math.min(m.contentWidth - x, r.width);
    const height = Math.min(m.contentHeight - y, r.height);
    if (width < 8 || height < 8) return null;
    return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
  }

  function updateDragRect(clientX: number, clientY: number): void {
    const m = getScrollMetrics(activeScrollTarget);
    const point = clientToContent(m, clientX, clientY);
    const docX = point.x;
    const docY = point.y;

    if (mode === 'select' && dragKind === 'create') {
      const x = Math.min(dragStartX, docX);
      const y = Math.min(dragStartY, docY);
      const width = Math.abs(docX - dragStartX);
      const height = Math.abs(docY - dragStartY);
      currentRect = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) };
      renderSelectionUi();
      return;
    }

    if (mode === 'locked' && dragKind && dragKind !== 'create') {
      const dx = docX - dragStartX;
      const dy = docY - dragStartY;
      currentRect = applySelectionDrag(dragOriginRect, dragKind, dx, dy, {
        width: m.contentWidth,
        height: m.contentHeight,
      });
      renderSelectionUi();
    }
  }

  function onRafUpdate(): void {
    rafId = null;

    if (dragKind !== null) {
      const m = getScrollMetrics(activeScrollTarget);
      const dxScroll =
        m.maxScrollX > 0 ? computeRangeEdgeScrollDelta(lastClientX, m.portLeft, m.portRight) : 0;
      const dyScroll =
        m.maxScrollY > 0 ? computeRangeEdgeScrollDelta(lastClientY, m.portTop, m.portBottom) : 0;

      if (dxScroll !== 0 || dyScroll !== 0) {
        scrollTargetBy(activeScrollTarget, dxScroll, dyScroll);
      }

      updateDragRect(lastClientX, lastClientY);

      const after = getScrollMetrics(activeScrollTarget);
      const canScrollMore =
        (dxScroll < 0 && after.scrollX > 0) ||
        (dxScroll > 0 && after.scrollX < after.maxScrollX) ||
        (dyScroll < 0 && after.scrollY > 0) ||
        (dyScroll > 0 && after.scrollY < after.maxScrollY);
      if (canScrollMore) {
        scheduleUpdate();
      }
      return;
    }

    if (mode === 'select' && !dragKind) {
      hoveredRect = peekElementRect(lastClientX, lastClientY);
      currentRect = hoveredRect ?? { x: 0, y: 0, width: 0, height: 0 };
      renderSelectionUi();
    }
  }

  function scheduleUpdate(): void {
    if (rafId === null) {
      rafId = window.requestAnimationFrame(onRafUpdate);
    }
  }

  function onPointerMove(e: PointerEvent): void {
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    if (mode === 'select' || (mode === 'locked' && dragKind !== null)) {
      scheduleUpdate();
    }
  }

  function onWindowScroll(): void {
    if (dragKind !== null) {
      updateDragRect(lastClientX, lastClientY);
      return;
    }
    if (mode === 'locked') {
      renderSelectionUi();
    } else if (mode === 'select') {
      scheduleUpdate();
    }
  }

  function onOverlayWheel(e: WheelEvent): void {
    if (mode !== 'select' && mode !== 'locked') return;
    if (mode === 'select' && dragKind === null) {
      setActiveScrollTarget(detectScrollTarget(e.clientX, e.clientY));
    }
    if (activeScrollTarget.kind !== 'element') return;

    e.preventDefault();
    const factor =
      e.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 32
        : e.deltaMode === WheelEvent.DOM_DELTA_PAGE
          ? window.innerHeight
          : 1;
    scrollTargetBy(activeScrollTarget, e.deltaX * factor, e.deltaY * factor);
    onWindowScroll();
  }

  function onBackdropPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    if (mode === 'locked') {
      // Starting a fresh drag from outside the locked selection
      setMode('select');
    }
    if (mode !== 'select') return;

    setActiveScrollTarget(detectScrollTarget(e.clientX, e.clientY));
    try {
      backdrop.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active capture
    }

    const m = getScrollMetrics(activeScrollTarget);
    const point = clientToContent(m, e.clientX, e.clientY);
    const docX = point.x;
    const docY = point.y;
    dragKind = 'create';
    dragStartX = docX;
    dragStartY = docY;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    hoveredRect = peekElementRect(e.clientX, e.clientY);
    currentRect = { x: Math.round(docX), y: Math.round(docY), width: 0, height: 0 };
  }

  function onSelectionPointerDown(e: PointerEvent): void {
    if (mode !== 'locked' || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.target as HTMLElement | null;
    const handle = (target?.dataset?.handle as ResizeHandle | undefined) ?? 'move';
    try {
      selection.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events without active capture
    }
    const m = getScrollMetrics(activeScrollTarget);
    const point = clientToContent(m, e.clientX, e.clientY);
    dragKind = handle;
    dragStartX = point.x;
    dragStartY = point.y;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    dragOriginRect = { ...currentRect };
  }

  function onWindowPointerUp(e: PointerEvent): void {
    if (!dragKind) return;
    e.preventDefault();
    e.stopPropagation();

    const kind = dragKind;
    if (kind === 'create') {
      dragKind = null;
      const m = getScrollMetrics(activeScrollTarget);
      const point = clientToContent(m, e.clientX, e.clientY);
      const docX = point.x;
      const docY = point.y;
      const dragW = Math.abs(docX - dragStartX);
      const dragH = Math.abs(docY - dragStartY);
      if (dragW >= 8 && dragH >= 8) {
        currentRect = {
          x: Math.round(Math.min(dragStartX, docX)),
          y: Math.round(Math.min(dragStartY, docY)),
          width: Math.round(dragW),
          height: Math.round(dragH),
        };
        setMode('locked');
      } else if (hoveredRect && hoveredRect.width >= 8 && hoveredRect.height >= 8) {
        currentRect = { ...hoveredRect };
        setMode('locked');
      } else {
        currentRect = { x: 0, y: 0, width: 0, height: 0 };
        renderSelectionUi();
      }
    } else {
      updateDragRect(e.clientX, e.clientY);
      dragKind = null;
    }
  }

  interface SavedOverlayStyle {
    vis: string;
    visPrio: string;
    op: string;
    opPrio: string;
  }

  interface ScrollPrepState {
    origX: number;
    origY: number;
    prevScrollBehavior: string;
    hiddenOverlays: Map<HTMLElement, SavedOverlayStyle>;
  }

  function beginScrollCapture(target: ScrollTarget): ScrollPrepState {
    const m = getScrollMetrics(target);
    let prevScrollBehavior = '';
    if (target.kind === 'element' && target.el.isConnected) {
      prevScrollBehavior = target.el.style.scrollBehavior;
      target.el.setAttribute('data-devside-scroll-target', '1');
      target.el.style.scrollBehavior = 'auto';
    }
    if (!document.getElementById('__devside-shot-prep')) {
      const prepStyle = document.createElement('style');
      prepStyle.id = '__devside-shot-prep';
      prepStyle.textContent = `
        html, body, [data-devside-scroll-target] { scroll-behavior: auto !important; scrollbar-width: none !important; }
        html::-webkit-scrollbar, body::-webkit-scrollbar, [data-devside-scroll-target]::-webkit-scrollbar { display: none !important; }
      `;
      document.head.appendChild(prepStyle);
    }
    return {
      origX: m.scrollX,
      origY: m.scrollY,
      prevScrollBehavior,
      hiddenOverlays: new Map<HTMLElement, SavedOverlayStyle>(),
    };
  }

  function hideOverlayElement(
    el: HTMLElement,
    scrollEl: HTMLElement | null,
    hidden: Map<HTMLElement, SavedOverlayStyle>,
  ): void {
    if (
      el === host ||
      el === document.documentElement ||
      el === document.body ||
      hidden.has(el) ||
      (scrollEl && (el === scrollEl || containsCrossShadow(el, scrollEl)))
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
  }

  function hideOverlaysForSlice(
    target: ScrollTarget,
    includeTopHeaders: boolean,
    hidden: Map<HTMLElement, SavedOverlayStyle>,
    runFullDomScan: boolean,
  ): void {
    const m = getScrollMetrics(target);
    const portBox = { left: m.portLeft, top: m.portTop, right: m.portRight, bottom: m.portBottom };
    const portH = Math.max(1, m.portBottom - m.portTop);
    const scrollEl = target.kind === 'element' && target.el.isConnected ? target.el : null;

    // 1. Paint-order hit-testing across viewport/scroller sample grid (catches
    //    floating composer bars, gradient overlays, badges, sticky bars, Shadow DOM)
    const samplePts = buildOverlaySamplePoints(m.portLeft, m.portTop, m.portRight, m.portBottom);
    for (const pt of samplePts) {
      const stack = deepElementsFromPoint(pt.x, pt.y);
      if (scrollEl) {
        for (const el of stack) {
          if (el === scrollEl) break;
          if (el === host || el === document.body || el === document.documentElement) continue;

          if (!containsCrossShadow(scrollEl, el) && !containsCrossShadow(el, scrollEl)) {
            let startEl: Element | null = el;
            while (startEl && !(startEl instanceof HTMLElement)) {
              startEl = getParentCrossShadow(startEl);
            }
            if (!startEl || startEl === host || startEl === document.body || startEl === document.documentElement) {
              continue;
            }
            let rootEl: HTMLElement = startEl;
            let cur: Element | null = getParentCrossShadow(rootEl);
            while (cur && cur !== document.body && cur !== document.documentElement && cur !== host) {
              if (cur === scrollEl || containsCrossShadow(cur, scrollEl)) break;
              if (cur instanceof HTMLElement) {
                const cr = cur.getBoundingClientRect();
                const pos = window.getComputedStyle(cur).position;
                if (
                  cr.height < portH * 0.72 ||
                  ((pos === 'fixed' || pos === 'sticky' || pos === 'absolute') && cr.height < portH * 0.85)
                ) {
                  rootEl = cur;
                } else {
                  break;
                }
              }
              cur = getParentCrossShadow(cur);
            }
            const rr = rootEl.getBoundingClientRect();
            if (rr.height < portH * 0.85 && (includeTopHeaders || !isTopHeaderBand(rr, m.portTop, m.portBottom))) {
              hideOverlayElement(rootEl, scrollEl, hidden);
            }
          } else if (containsCrossShadow(scrollEl, el)) {
            let cur: Element | null = el;
            while (cur && cur !== scrollEl) {
              if (cur instanceof HTMLElement) {
                const pos = window.getComputedStyle(cur).position;
                if (pos === 'fixed' || pos === 'sticky') {
                  const cr = cur.getBoundingClientRect();
                  if (cr.height < portH * 0.72 && (includeTopHeaders || !isTopHeaderBand(cr, m.portTop, m.portBottom))) {
                    hideOverlayElement(cur, scrollEl, hidden);
                  }
                }
              }
              cur = getParentCrossShadow(cur);
            }
          }
        }
      } else {
        for (const el of stack) {
          if (el === host || el === document.body || el === document.documentElement) continue;
          let cur: Element | null = el;
          while (cur && cur !== document.body && cur !== document.documentElement && cur !== host) {
            if (cur instanceof HTMLElement) {
              const pos = window.getComputedStyle(cur).position;
              if (pos === 'fixed' || pos === 'sticky') {
                const cr = cur.getBoundingClientRect();
                if (
                  cr.height < window.innerHeight * 0.78 &&
                  (includeTopHeaders || !isTopHeaderBand(cr, m.portTop, m.portBottom))
                ) {
                  hideOverlayElement(cur, null, hidden);
                }
              }
            }
            cur = getParentCrossShadow(cur);
          }
        }
      }
    }

    // 2. Ancestor-sibling overlap scan around scrollEl (catches pointer-events: none
    //    gradient fades & absolute composer overlays sharing a wrapper with scroller)
    if (scrollEl) {
      let cur: Element | null = scrollEl;
      for (let level = 0; level < 6 && cur; level++) {
        const parent = getParentCrossShadow(cur);
        if (!parent || parent === document.body || parent === document.documentElement) break;
        for (let i = 0; i < parent.children.length; i++) {
          const sib = parent.children[i];
          if (sib === cur || !(sib instanceof HTMLElement) || sib === host || hidden.has(sib)) continue;
          if (containsCrossShadow(sib, scrollEl)) continue;
          const cs = window.getComputedStyle(sib);
          if (cs.display === 'none' || cs.visibility === 'hidden') continue;
          const sr = sib.getBoundingClientRect();
          if (!rectsOverlapBy(sr, portBox, 16, 12)) continue;
          if (sr.height < portH * 0.75) {
            if (includeTopHeaders || !isTopHeaderBand(sr, m.portTop, m.portBottom)) {
              hideOverlayElement(sib, scrollEl, hidden);
            }
          } else {
            const inspectChildren = (container: HTMLElement, depth: number): void => {
              if (depth > 2) return;
              for (let j = 0; j < container.children.length; j++) {
                const child = container.children[j];
                if (!(child instanceof HTMLElement) || child === host || hidden.has(child)) continue;
                const ccs = window.getComputedStyle(child);
                if (ccs.display === 'none' || ccs.visibility === 'hidden') continue;
                const cr = child.getBoundingClientRect();
                if (!rectsOverlapBy(cr, portBox, 16, 12)) continue;
                if (cr.height < portH * 0.75) {
                  if (includeTopHeaders || !isTopHeaderBand(cr, m.portTop, m.portBottom)) {
                    hideOverlayElement(child, scrollEl, hidden);
                  }
                } else {
                  inspectChildren(child, depth + 1);
                }
              }
            };
            inspectChildren(sib, 1);
          }
        }
        cur = parent;
      }
    }

    // 3. Supplemental Shadow-DOM-aware fixed/sticky scan
    if (runFullDomScan && document.body) {
      const domStack: Element[] = [document.body];
      let scanned = 0;
      while (domStack.length > 0 && scanned < 8000) {
        const node = domStack.pop()!;
        scanned++;
        if (node === host) continue;
        const tag = node.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'SVG' || tag === 'NOSCRIPT') continue;
        if (
          node instanceof HTMLElement &&
          !hidden.has(node) &&
          !(scrollEl && (node === scrollEl || containsCrossShadow(node, scrollEl)))
        ) {
          const pos = window.getComputedStyle(node).position;
          if (pos === 'fixed' || pos === 'sticky') {
            const nr = node.getBoundingClientRect();
            if (
              nr.height < window.innerHeight * 0.75 &&
              rectsOverlapBy(nr, portBox, 8, 8) &&
              (includeTopHeaders || !isTopHeaderBand(nr, m.portTop, m.portBottom))
            ) {
              hideOverlayElement(node, scrollEl, hidden);
            }
          }
        }
        for (let i = node.children.length - 1; i >= 0; i--) {
          domStack.push(node.children[i]);
        }
        if (node.shadowRoot) {
          for (let i = node.shadowRoot.children.length - 1; i >= 0; i--) {
            domStack.push(node.shadowRoot.children[i]);
          }
        }
      }
    }
  }

  function endScrollCapture(target: ScrollTarget, state: ScrollPrepState): void {
    host.style.visibility = 'visible';
    document.getElementById('__devside-shot-prep')?.remove();
    state.hiddenOverlays.forEach((saved, el) => {
      if (!el.isConnected) return;
      if (saved.vis) {
        el.style.setProperty('visibility', saved.vis, saved.visPrio);
      } else {
        el.style.removeProperty('visibility');
      }
      if (saved.op) {
        el.style.setProperty('opacity', saved.op, saved.opPrio);
      } else {
        el.style.removeProperty('opacity');
      }
    });
    state.hiddenOverlays.clear();
    if (target.kind === 'element' && target.el.isConnected) {
      target.el.removeAttribute('data-devside-scroll-target');
      target.el.style.scrollBehavior = state.prevScrollBehavior;
    }
    scrollTargetTo(target, state.origX, state.origY);
  }

  async function stitchSlices(options: {
    target: ScrollTarget;
    plan: ReturnType<typeof computeFullPageSlices>;
    regionX: number | null;
    regionWidth: number | null;
    label: string;
    captureMode: 'fullpage' | 'region';
  }): Promise<ReadyCapture | null> {
    const { target, plan, regionX, regionWidth, label, captureMode } = options;
    cancelFullPage = false;
    setMode('capturing');

    const prepState = beginScrollCapture(target);
    let didFullFixedScan = false;
    let didTopFixedScan = false;

    try {
      const viewportWidth = window.innerWidth;
      const viewportHeight = window.innerHeight;
      const initialMetrics = getScrollMetrics(target);
      const maxScrollX = initialMetrics.maxScrollX;

      let stitchCanvas: HTMLCanvasElement | null = null;
      let stitchCtx: CanvasRenderingContext2D | null = null;
      let scaleX = 1;
      let scaleY = 1;
      let cropX = 0;
      let cropWidth = 0;

      for (let i = 0; i < plan.slices.length; i++) {
        if (cancelFullPage) return null;

        progressText.textContent = `${label} (${i + 1}/${plan.slices.length})…`;
        const slice = plan.slices[i];

        const targetScrollX = regionX !== null ? Math.max(0, Math.min(regionX, maxScrollX)) : 0;
        scrollTargetTo(target, targetScrollX, slice.scrollY);
        await sleep(i === 0 ? 180 : 560);
        if (cancelFullPage) return null;

        host.style.visibility = 'hidden';
        let dataUrl: string;
        try {
          const includeTop = target.kind === 'element' || slice.scrollY > 0;
          const needFullScan = !didFullFixedScan || (includeTop && !didTopFixedScan);
          hideOverlaysForSlice(target, includeTop, prepState.hiddenOverlays, needFullScan);
          didFullFixedScan = true;
          if (includeTop) didTopFixedScan = true;
          await waitTwoFrames();
          dataUrl = await requestVisibleTabDataUrl();
        } finally {
          host.style.visibility = 'visible';
        }

        const img = await loadImage(dataUrl);
        if (!stitchCanvas) {
          scaleX = img.naturalWidth / Math.max(1, viewportWidth);
          scaleY = img.naturalHeight / Math.max(1, viewportHeight);
          const actualMetrics = getScrollMetrics(target);
          if (regionX !== null && regionWidth !== null) {
            // `regionX` is a scroll-content coordinate; convert it back into a
            // viewport crop coordinate using the actual scroll offset instead of
            // treating it as a scroll position.
            const viewportPoint = contentToViewport(actualMetrics, regionX, 0);
            const viewX = Math.max(
              actualMetrics.portLeft,
              Math.min(actualMetrics.portRight - 1, viewportPoint.x),
            );
            const clampedCssW = Math.max(1, Math.min(regionWidth, actualMetrics.portRight - viewX));
            cropX = Math.max(0, Math.min(img.naturalWidth - 1, Math.round(viewX * scaleX)));
            cropWidth = Math.max(1, Math.min(img.naturalWidth - cropX, Math.round(clampedCssW * scaleX)));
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
      }

      if (!stitchCanvas) throw new Error('No screenshot frames captured.');
      const blob = await canvasToBlob(stitchCanvas);
      return {
        blob,
        dataUrl: stitchCanvas.toDataURL('image/png'),
        objectUrl: URL.createObjectURL(blob),
        width: stitchCanvas.width,
        height: stitchCanvas.height,
        captureMode,
      };
    } finally {
      endScrollCapture(target, prepState);
    }
  }

  async function captureRegion(): Promise<ReadyCapture | null> {
    const rect = { ...currentRect };
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const m = getScrollMetrics(activeScrollTarget);
    const viewportPoint = contentToViewport(m, rect.x, rect.y);
    const viewX = Math.round(viewportPoint.x);
    const viewY = Math.round(viewportPoint.y);
    const fitsViewport =
      viewX >= m.portLeft &&
      viewY >= m.portTop &&
      viewX + rect.width <= m.portRight &&
      viewY + rect.height <= m.portBottom;

    if (fitsViewport) {
      host.style.visibility = 'hidden';
      let dataUrl: string;
      try {
        await waitTwoFrames();
        dataUrl = await requestVisibleTabDataUrl();
      } finally {
        host.style.visibility = 'visible';
      }

      const img = await loadImage(dataUrl);
      const crop = clampCropRect(
        { x: viewX, y: viewY, width: rect.width, height: rect.height },
        viewport,
        {
          width: img.naturalWidth,
          height: img.naturalHeight,
        },
      );
      const canvas = document.createElement('canvas');
      canvas.width = crop.width;
      canvas.height = crop.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas 2D context unavailable.');
      ctx.drawImage(img, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height);

      const blob = await canvasToBlob(canvas);
      return {
        blob,
        dataUrl: canvas.toDataURL('image/png'),
        objectUrl: URL.createObjectURL(blob),
        width: canvas.width,
        height: canvas.height,
        captureMode: 'region',
      };
    }

    const plan = computeContainerRegionSlices({
      // Selection coordinates are relative to the scroller's content origin.
      regionY: rect.y,
      regionHeight: rect.height,
      contentRelative: true,
      viewportHeight: viewport.height,
      portTop: m.portTop,
      portBottom: m.portBottom,
      maxScrollY: m.maxScrollY,
    });
    return stitchSlices({
      target: activeScrollTarget,
      plan,
      regionX: rect.x,
      regionWidth: rect.width,
      label: 'Capturing region',
      captureMode: 'region',
    });
  }

  async function captureVisible(): Promise<ReadyCapture> {
    host.style.visibility = 'hidden';
    let dataUrl: string;
    try {
      await waitTwoFrames();
      dataUrl = await requestVisibleTabDataUrl();
    } finally {
      host.style.visibility = 'visible';
    }

    const img = await loadImage(dataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');
    ctx.drawImage(img, 0, 0);

    const blob = await canvasToBlob(canvas);
    return {
      blob,
      dataUrl: canvas.toDataURL('image/png'),
      objectUrl: URL.createObjectURL(blob),
      width: canvas.width,
      height: canvas.height,
      captureMode: 'visible',
    };
  }

  async function captureFullPage(): Promise<ReadyCapture | null> {
    const target = detectScrollTarget(window.innerWidth / 2, window.innerHeight / 2);
    setActiveScrollTarget(target);
    const m = getScrollMetrics(target);
    if (target.kind === 'window') {
      const plan = computeFullPageSlices(m.contentHeight, window.innerHeight);
      return stitchSlices({
        target,
        plan,
        regionX: null,
        regionWidth: null,
        label: 'Capturing full page',
        captureMode: 'fullpage',
      });
    }

    const regionW = Math.max(1, m.portRight - m.portLeft);
    // Prefer the scroller's real content height: `m.contentHeight` is derived
    // from the viewport-clamped port height, so it undercounts when the element
    // extends past the visible viewport. Keep the larger value so a short
    // clientHeight can't drop content that is still visible in the port.
    const regionH = Math.max(
      1,
      target.el.isConnected ? target.el.scrollHeight : 0,
      m.contentHeight,
    );
    const plan = computeContainerRegionSlices({
      // Start at content origin 0 and cover the full scrollable height.
      regionY: 0,
      regionHeight: regionH,
      contentRelative: true,
      viewportHeight: window.innerHeight,
      portTop: m.portTop,
      portBottom: m.portBottom,
      maxScrollY: m.maxScrollY,
    });
    return stitchSlices({
      target,
      plan,
      // Content coordinate 0: the left edge of the scrollable content.
      regionX: 0,
      regionWidth: regionW,
      label: 'Capturing full page',
      captureMode: 'fullpage',
    });
  }

  function showPreviewModal(cap: ReadyCapture): void {
    revokePreview();
    previewCapture = cap;
    modalTitle.textContent =
      cap.captureMode === 'fullpage'
        ? 'Full Page Screenshot'
        : cap.captureMode === 'region'
          ? 'Region Screenshot'
          : 'Visible Screenshot';
    modalMeta.textContent = `${cap.width} × ${cap.height} px · ${formatBytes(cap.blob.size)}`;
    modalImg.src = cap.objectUrl;
    setStatus('');
    setMode('preview');
  }

  async function copyBlobToClipboard(blob: Blob): Promise<void> {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }

  function triggerDownload(cap: ReadyCapture): void {
    const slug =
      (document.title || 'page')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 32) || 'capture';
    const a = document.createElement('a');
    a.href = cap.objectUrl;
    a.download = `devside-${cap.captureMode}-${slug}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function openCaptureInEditor(cap: ReadyCapture): Promise<void> {
    const resp = (await ext?.runtime?.sendMessage({
      type: 'DEVSIDE_OPEN_IN_EDITOR',
      dataUrl: cap.dataUrl,
      width: cap.width,
      height: cap.height,
      title: document.title || 'screenshot',
      url: window.location.href,
      mode: cap.captureMode,
    } satisfies RuntimeMessage)) as { ok?: boolean; error?: string } | undefined;
    if (!resp?.ok) {
      throw new Error(resp?.error ?? 'Could not open screenshot annotator.');
    }
  }

  // Top-right button handlers
  btnFullPage.addEventListener('click', () => {
    void (async () => {
      try {
        const cap = await captureFullPage();
        if (cap) {
          showPreviewModal(cap);
        } else {
          setMode('select');
        }
      } catch (err) {
        setMode('select');
        hintPill.textContent = err instanceof Error ? err.message : 'Full-page capture failed.';
      }
    })();
  });

  btnVisible.addEventListener('click', () => {
    void (async () => {
      try {
        const cap = await captureVisible();
        showPreviewModal(cap);
      } catch (err) {
        setMode('select');
        hintPill.textContent = err instanceof Error ? err.message : 'Visible capture failed.';
      }
    })();
  });

  btnCloseTop.addEventListener('click', () => cleanup());
  btnProgressCancel.addEventListener('click', () => {
    cancelFullPage = true;
  });

  // Selection action handlers
  btnSelCancel.addEventListener('click', () => {
    currentRect = { x: 0, y: 0, width: 0, height: 0 };
    setMode('select');
  });

  btnSelCopy.addEventListener('click', () => {
    void (async () => {
      try {
        const cap = await captureRegion();
        if (!cap) {
          setMode('locked');
          return;
        }
        try {
          await copyBlobToClipboard(cap.blob);
          URL.revokeObjectURL(cap.objectUrl);
          btnSelCopy.textContent = 'Copied!';
          window.setTimeout(() => cleanup(), 450);
        } catch (err) {
          // If clipboard write fails inside the page, fall back to preview modal so user can download/open editor
          showPreviewModal(cap);
          setStatus(
            err instanceof Error
              ? 'Clipboard blocked by page — use Download or Annotate / Blur.'
              : 'Clipboard unavailable — use Download.',
            true,
          );
        }
      } catch (err) {
        hintPill.textContent = err instanceof Error ? err.message : 'Region capture failed.';
        setMode('locked');
      }
    })();
  });

  btnSelDownload.addEventListener('click', () => {
    void (async () => {
      try {
        const cap = await captureRegion();
        if (!cap) {
          setMode('locked');
          return;
        }
        triggerDownload(cap);
        window.setTimeout(() => {
          URL.revokeObjectURL(cap.objectUrl);
          cleanup();
        }, 250);
      } catch (err) {
        hintPill.textContent = err instanceof Error ? err.message : 'Download failed.';
        setMode('locked');
      }
    })();
  });

  btnSelAnnotate.addEventListener('click', () => {
    void (async () => {
      try {
        const cap = await captureRegion();
        if (!cap) {
          setMode('locked');
          return;
        }
        await openCaptureInEditor(cap);
        URL.revokeObjectURL(cap.objectUrl);
        cleanup();
      } catch (err) {
        hintPill.textContent = err instanceof Error ? err.message : 'Could not open editor.';
        setMode('locked');
      }
    })();
  });

  // Modal action handlers
  btnModalClose.addEventListener('click', () => cleanup());

  btnModalCopy.addEventListener('click', () => {
    if (!previewCapture) return;
    void (async () => {
      try {
        await copyBlobToClipboard(previewCapture!.blob);
        btnModalCopy.textContent = 'Copied!';
        setStatus('Copied PNG to clipboard!');
        window.setTimeout(() => {
          btnModalCopy.textContent = 'Copy';
        }, 1500);
      } catch {
        setStatus('Clipboard write blocked on this page — use Download or Annotate / Blur.', true);
      }
    })();
  });

  btnModalDownload.addEventListener('click', () => {
    if (!previewCapture) return;
    triggerDownload(previewCapture);
    setStatus('Downloaded PNG!');
  });

  btnModalAnnotate.addEventListener('click', () => {
    if (!previewCapture) return;
    void (async () => {
      try {
        btnModalAnnotate.disabled = true;
        await openCaptureInEditor(previewCapture!);
        cleanup();
      } catch (err) {
        btnModalAnnotate.disabled = false;
        setStatus(err instanceof Error ? err.message : 'Failed to open editor.', true);
      }
    })();
  });

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelFullPage = true;
      cleanup();
    }
  }

  function onRuntimeMessage(msg: RuntimeMessage): void {
    if (msg?.type === 'DEVSIDE_STOP_TAKE_SCREENSHOT') {
      cancelFullPage = true;
      cleanup();
    }
  }

  function cleanup(): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    cancelFullPage = true;
    revokePreview();
    backdrop.removeEventListener('pointerdown', onBackdropPointerDown);
    backdrop.removeEventListener('wheel', onOverlayWheel);
    selection.removeEventListener('pointerdown', onSelectionPointerDown);
    selection.removeEventListener('wheel', onOverlayWheel);
    if (activeScrollTarget.kind === 'element') {
      activeScrollTarget.el.removeEventListener('scroll', onWindowScroll);
    }
    window.removeEventListener('pointermove', onPointerMove, true);
    window.removeEventListener('pointerup', onWindowPointerUp, true);
    window.removeEventListener('scroll', onWindowScroll, true);
    window.removeEventListener('keydown', onKeyDown, true);
    ext?.runtime?.onMessage?.removeListener(onRuntimeMessage);
    host.remove();
    delete window.__devSideTakeScreenshotCleanup;
  }

  backdrop.addEventListener('pointerdown', onBackdropPointerDown);
  backdrop.addEventListener('wheel', onOverlayWheel, { passive: false });
  selection.addEventListener('pointerdown', onSelectionPointerDown);
  selection.addEventListener('wheel', onOverlayWheel, { passive: false });
  window.addEventListener('pointermove', onPointerMove, true);
  window.addEventListener('pointerup', onWindowPointerUp, true);
  window.addEventListener('scroll', onWindowScroll, { passive: true, capture: true });
  window.addEventListener('keydown', onKeyDown, true);
  ext?.runtime?.onMessage?.addListener(onRuntimeMessage);

  setActiveScrollTarget(detectScrollTarget(window.innerWidth / 2, window.innerHeight / 2));
  setMode('select');
  window.__devSideTakeScreenshotCleanup = cleanup;
})();
