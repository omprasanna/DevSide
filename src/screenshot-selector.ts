/**
 * Firefox-style interactive Region & Element Screenshot Selector.
 * - Hover highlights DOM elements; click to snap-capture an element.
 * - Click and drag anywhere to draw a custom rectangular region.
 * - Esc cancels cleanly; overlay removes itself before signaling capture so
 *   no cyan borders leak into the final screenshot.
 */
import type { RuntimeMessage } from './extension/types';

declare global {
  interface Window {
    __devSideRegionCleanup?: () => void;
  }
}

(() => {
  if (typeof window.__devSideRegionCleanup === 'function') {
    window.__devSideRegionCleanup();
  }

  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  const host = document.createElement('div');
  host.id = '__devside-region-host';
  host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    .layer {
      position: fixed;
      inset: 0;
      cursor: crosshair;
      user-select: none;
    }
    .selection {
      position: fixed;
      border: 2px solid #38bdf8;
      box-shadow: 0 0 0 99999px rgba(2, 6, 23, 0.52);
      border-radius: 2px;
      pointer-events: none;
      box-sizing: border-box;
      display: none;
    }
    .pill {
      position: fixed;
      top: 14px;
      left: 50%;
      transform: translateX(-50%);
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.55);
      border-radius: 999px;
      padding: 6px 14px;
      font: 12px/1.3 ui-sans-serif, system-ui, sans-serif;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.45);
      pointer-events: none;
      white-space: nowrap;
    }
    .dim {
      position: fixed;
      background: #0f172a;
      color: #38bdf8;
      border: 1px solid rgba(56, 189, 248, 0.5);
      border-radius: 4px;
      padding: 2px 6px;
      font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      pointer-events: none;
      display: none;
    }
  `;

  const layer = document.createElement('div');
  layer.className = 'layer';
  const selection = document.createElement('div');
  selection.className = 'selection';
  const pill = document.createElement('div');
  pill.className = 'pill';
  pill.textContent = 'Click an element or drag a region to capture · Press Esc to cancel';
  const dim = document.createElement('div');
  dim.className = 'dim';

  shadow.append(style, layer, selection, dim, pill);
  document.documentElement.appendChild(host);

  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let currentRect = { x: 0, y: 0, width: 0, height: 0 };
  let hoveredElementRect: { x: number; y: number; width: number; height: number } | null = null;
  let rafId: number | null = null;
  let lastClientX = 0;
  let lastClientY = 0;
  let sourceTabId: number | null = null;

  function renderBox(rect: { x: number; y: number; width: number; height: number }): void {
    if (rect.width < 2 || rect.height < 2) {
      selection.style.display = 'none';
      dim.style.display = 'none';
      return;
    }
    selection.style.display = 'block';
    selection.style.left = `${rect.x}px`;
    selection.style.top = `${rect.y}px`;
    selection.style.width = `${rect.width}px`;
    selection.style.height = `${rect.height}px`;

    dim.style.display = 'block';
    dim.textContent = `${Math.round(rect.width)} × ${Math.round(rect.height)} px`;
    dim.style.left = `${Math.min(window.innerWidth - 110, Math.max(8, rect.x))}px`;
    dim.style.top = `${Math.max(8, rect.y - 24)}px`;
  }

  function elementRectAt(
    clientX: number,
    clientY: number,
  ): { x: number; y: number; width: number; height: number } | null {
    // Temporarily disable pointer-events on host to peek at the element underneath.
    host.style.pointerEvents = 'none';
    const el = document.elementFromPoint(clientX, clientY);
    host.style.pointerEvents = 'auto';

    if (!el || el === host || el === document.documentElement) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.max(0, r.left),
      y: Math.max(0, r.top),
      width: Math.min(window.innerWidth - Math.max(0, r.left), r.width),
      height: Math.min(window.innerHeight - Math.max(0, r.top), r.height),
    };
  }

  function updateHover(): void {
    rafId = null;
    if (isDragging) {
      const x = Math.min(startX, lastClientX);
      const y = Math.min(startY, lastClientY);
      const width = Math.abs(lastClientX - startX);
      const height = Math.abs(lastClientY - startY);
      currentRect = { x, y, width, height };
      renderBox(currentRect);
      return;
    }

    const rect = elementRectAt(lastClientX, lastClientY);
    hoveredElementRect = rect;
    renderBox(rect ?? { x: 0, y: 0, width: 0, height: 0 });
  }

  function onPointerMove(e: PointerEvent): void {
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(updateHover);
    }
  }

  function onPointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    isDragging = true;
    startX = e.clientX;
    startY = e.clientY;
    lastClientX = e.clientX;
    lastClientY = e.clientY;
    currentRect = { x: startX, y: startY, width: 0, height: 0 };
    // Capture the element under the pointer at press time. A quick click can
    // otherwise fall back to a hover rect from an older pointer position.
    hoveredElementRect = elementRectAt(e.clientX, e.clientY);
  }

  function onPointerUp(e: PointerEvent): void {
    if (!isDragging) return;
    e.preventDefault();
    e.stopPropagation();
    isDragging = false;

    const dragW = Math.abs(e.clientX - startX);
    const dragH = Math.abs(e.clientY - startY);

    const finalRect =
      dragW >= 6 && dragH >= 6
        ? {
            x: Math.min(startX, e.clientX),
            y: Math.min(startY, e.clientY),
            width: dragW,
            height: dragH,
          }
        : hoveredElementRect;

    const viewport = { width: window.innerWidth, height: window.innerHeight };
    cleanup(false);

    if (finalRect && finalRect.width >= 4 && finalRect.height >= 4) {
      // Wait two animation frames so the overlay is completely repainted away before capture
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          void ext?.runtime?.sendMessage({
            type: 'DEVSIDE_REGION_SELECTED',
            rect: finalRect,
            viewport,
            tabId: sourceTabId ?? undefined,
          } satisfies RuntimeMessage);
        });
      });
    } else {
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_REGION_CANCELLED',
      } satisfies RuntimeMessage);
    }
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cleanup(true);
    }
  }

  function onMessage(msg: RuntimeMessage): void {
    if (msg?.type === 'DEVSIDE_INIT_REGION_SELECT') {
      sourceTabId = msg.tabId;
      return;
    }
    if (msg?.type === 'DEVSIDE_STOP_REGION_SELECT') {
      cleanup(false);
    }
  }

  function cleanup(notifyCancel: boolean): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    layer.removeEventListener('pointermove', onPointerMove);
    layer.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('keydown', onKeyDown, true);
    ext?.runtime?.onMessage?.removeListener(onMessage);
    host.remove();
    delete window.__devSideRegionCleanup;

    if (notifyCancel) {
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_REGION_CANCELLED',
      } satisfies RuntimeMessage);
    }
  }

  layer.addEventListener('pointermove', onPointerMove);
  layer.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointerup', onPointerUp, true);
  window.addEventListener('keydown', onKeyDown, true);
  ext?.runtime?.onMessage?.addListener(onMessage);

  window.__devSideRegionCleanup = () => cleanup(false);
})();
