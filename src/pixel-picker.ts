/**
 * Firefox Page Pixel Magnifier (fallback when window.EyeDropper is unavailable).
 * Samples exact pixel colors from a tab screenshot inside a closed Shadow DOM loupe.
 */
import type { RuntimeMessage } from './extension/types';

declare global {
  interface Window {
    __devSidePixelPickerCleanup?: () => void;
  }
}

(() => {
  if (typeof window.__devSidePixelPickerCleanup === 'function') {
    window.__devSidePixelPickerCleanup();
  }

  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  const host = document.createElement('div');
  host.id = '__devside-pixel-picker-host';
  host.style.cssText =
    'position:fixed;inset:0;z-index:2147483647;cursor:crosshair;background:transparent;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    .backdrop {
      position: fixed;
      inset: 0;
      cursor: crosshair;
    }
    .loupe {
      position: fixed;
      pointer-events: none;
      display: none;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      z-index: 2147483647;
    }
    .ring {
      width: 96px;
      height: 96px;
      border-radius: 50%;
      overflow: hidden;
      border: 3px solid #38bdf8;
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      background: #0f172a;
      position: relative;
    }
    canvas {
      width: 96px;
      height: 96px;
      image-rendering: pixelated;
      display: block;
    }
    .crosshair {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 10px;
      height: 10px;
      margin-left: -5px;
      margin-top: -5px;
      border: 1.5px solid #ffffff;
      box-shadow: 0 0 0 1px rgba(0,0,0,0.8);
      box-sizing: border-box;
    }
    .badge {
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.5);
      border-radius: 999px;
      padding: 3px 10px;
      font: 11px/1.3 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      display: flex;
      align-items: center;
      gap: 6px;
      box-shadow: 0 6px 18px rgba(0,0,0,0.45);
    }
    .dot {
      width: 10px;
      height: 10px;
      border-radius: 50%;
      border: 1px solid rgba(255,255,255,0.5);
    }
  `;

  const backdrop = document.createElement('div');
  backdrop.className = 'backdrop';

  const loupe = document.createElement('div');
  loupe.className = 'loupe';

  const ring = document.createElement('div');
  ring.className = 'ring';
  const zoomCanvas = document.createElement('canvas');
  zoomCanvas.width = 96;
  zoomCanvas.height = 96;
  const zoomCtx = zoomCanvas.getContext('2d');
  if (zoomCtx) zoomCtx.imageSmoothingEnabled = false;
  const crosshair = document.createElement('div');
  crosshair.className = 'crosshair';
  ring.append(zoomCanvas, crosshair);

  const badge = document.createElement('div');
  badge.className = 'badge';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const hexLabel = document.createElement('span');
  hexLabel.textContent = '#000000';
  badge.append(dot, hexLabel);

  loupe.append(ring, badge);
  shadow.append(style, backdrop, loupe);
  document.documentElement.appendChild(host);

  let sourceCanvas: HTMLCanvasElement | null = null;
  let sourceCtx: CanvasRenderingContext2D | null = null;
  let currentHex = '#000000';
  let rafId: number | null = null;
  let lastX = 0;
  let lastY = 0;

  function toHex(r: number, g: number, b: number): string {
    const h = (n: number) => n.toString(16).padStart(2, '0');
    return `#${h(r)}${h(g)}${h(b)}`;
  }

  function loadSnapshot(dataUrl: string): void {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth;
      c.height = img.naturalHeight;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0);
      sourceCanvas = c;
      sourceCtx = ctx;
    };
    img.src = dataUrl;
  }

  function renderLoupe(): void {
    rafId = null;
    if (!sourceCanvas || !sourceCtx || !zoomCtx) return;

    const scaleX = sourceCanvas.width / Math.max(1, window.innerWidth);
    const scaleY = sourceCanvas.height / Math.max(1, window.innerHeight);
    const sx = Math.max(0, Math.min(sourceCanvas.width - 1, Math.round(lastX * scaleX)));
    const sy = Math.max(0, Math.min(sourceCanvas.height - 1, Math.round(lastY * scaleY)));

    const pixel = sourceCtx.getImageData(sx, sy, 1, 1).data;
    currentHex = toHex(pixel[0], pixel[1], pixel[2]);
    dot.style.backgroundColor = currentHex;
    hexLabel.textContent = `${currentHex.toUpperCase()} · Esc`;

    // Keep the sampled source rectangle inside the image so edge pixels are
    // magnified correctly instead of being clipped or shifted.
    const sampleRadius = 6; // 12x12 zoomed into 96x96
    const sampleSize = sampleRadius * 2;
    const sampleW = Math.min(sampleSize, sourceCanvas.width);
    const sampleH = Math.min(sampleSize, sourceCanvas.height);
    const sampleX = Math.max(0, Math.min(sourceCanvas.width - sampleW, sx - sampleRadius));
    const sampleY = Math.max(0, Math.min(sourceCanvas.height - sampleH, sy - sampleRadius));
    zoomCtx.clearRect(0, 0, 96, 96);
    zoomCtx.drawImage(sourceCanvas, sampleX, sampleY, sampleW, sampleH, 0, 0, 96, 96);

    loupe.style.display = 'flex';
    let lx = lastX + 18;
    let ly = lastY + 18;
    if (lx + 110 > window.innerWidth) lx = Math.max(8, lastX - 118);
    if (ly + 130 > window.innerHeight) ly = Math.max(8, lastY - 134);
    loupe.style.left = `${lx}px`;
    loupe.style.top = `${ly}px`;
  }

  function onMouseMove(event: MouseEvent): void {
    lastX = event.clientX;
    lastY = event.clientY;
    if (rafId === null) {
      rafId = window.requestAnimationFrame(renderLoupe);
    }
  }

  function onClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();

    // Sample the exact click position instead of relying on the last rendered
    // frame. Without this, clicking before moving the mouse (or within the same
    // animation frame as the last move) picks a stale or default #000000 color.
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    lastX = event.clientX;
    lastY = event.clientY;
    renderLoupe();

    // The screenshot may not have decoded yet; ignore the click so the overlay
    // stays up rather than reporting black.
    if (!sourceCtx) return;

    void ext?.runtime?.sendMessage({
      type: 'DEVSIDE_PIXEL_PICKED',
      hex: currentHex,
    } satisfies RuntimeMessage);
    cleanup(false);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      cleanup(true);
    }
  }

  // The screenshot is frozen at capture time, so block scrolling while the
  // picker is open; otherwise the sampled pixel would no longer match the
  // cursor position on the live page.
  function onScrollIntent(event: Event): void {
    event.preventDefault();
  }

  function onMessage(message: RuntimeMessage): void {
    if (message?.type === 'DEVSIDE_INIT_PIXEL_PICKER') {
      loadSnapshot(message.dataUrl);
    } else if (message?.type === 'DEVSIDE_STOP_PIXEL_PICKER') {
      cleanup(false);
    }
  }

  function cleanup(notifyCancel: boolean): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    backdrop.removeEventListener('mousemove', onMouseMove);
    backdrop.removeEventListener('click', onClick);
    backdrop.removeEventListener('wheel', onScrollIntent);
    backdrop.removeEventListener('touchmove', onScrollIntent);
    window.removeEventListener('keydown', onKeyDown, true);
    ext?.runtime?.onMessage?.removeListener(onMessage);
    host.remove();
    delete window.__devSidePixelPickerCleanup;

    if (notifyCancel) {
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_PIXEL_CANCELLED',
      } satisfies RuntimeMessage);
    }
  }

  backdrop.addEventListener('mousemove', onMouseMove);
  backdrop.addEventListener('click', onClick);
  backdrop.addEventListener('wheel', onScrollIntent, { passive: false });
  backdrop.addEventListener('touchmove', onScrollIntent, { passive: false });
  window.addEventListener('keydown', onKeyDown, true);
  ext?.runtime?.onMessage?.addListener(onMessage);

  window.__devSidePixelPickerCleanup = () => cleanup(false);
})();
