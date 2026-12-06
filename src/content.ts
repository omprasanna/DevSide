import type { InspectedElementData, RuntimeMessage } from './extension/types';

declare global {
  interface Window {
    __devSideInspectorCleanup?: () => void;
  }
}

(() => {
  // Clean up any previous active session before starting fresh
  if (typeof window.__devSideInspectorCleanup === 'function') {
    window.__devSideInspectorCleanup();
  }

  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  const host = document.createElement('div');
  host.id = '__devside-inspector-host';
  host.style.cssText =
    'position:fixed;inset:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
  const shadow = host.attachShadow({ mode: 'closed' });

  const style = document.createElement('style');
  style.textContent = `
    .box {
      position: fixed;
      pointer-events: none;
      border: 2px solid #06b6d4;
      background: rgba(6, 182, 212, 0.14);
      border-radius: 3px;
      box-sizing: border-box;
      display: none;
      z-index: 2147483646;
    }
    .tooltip {
      position: fixed;
      pointer-events: none;
      background: #0f172a;
      color: #f8fafc;
      border: 1px solid rgba(56, 189, 248, 0.45);
      border-radius: 6px;
      padding: 5px 8px;
      font: 11px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
      white-space: nowrap;
      max-width: 300px;
      overflow: hidden;
      text-overflow: ellipsis;
      display: none;
      z-index: 2147483647;
    }
    .tag { color: #38bdf8; font-weight: 600; }
    .dim { color: #94a3b8; }
    .swatch {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 2px;
      border: 1px solid rgba(255,255,255,0.4);
      vertical-align: middle;
      margin-right: 4px;
    }
  `;

  const box = document.createElement('div');
  box.className = 'box';
  const tooltip = document.createElement('div');
  tooltip.className = 'tooltip';

  shadow.append(style, box, tooltip);
  document.documentElement.appendChild(host);

  const prevCursor = document.documentElement.style.cursor;
  document.documentElement.style.cursor = 'crosshair';

  let currentTarget: Element | null = null;
  let rafId: number | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;

  function renderHighlight(): void {
    rafId = null;
    if (!currentTarget || !currentTarget.isConnected) {
      box.style.display = 'none';
      tooltip.style.display = 'none';
      return;
    }

    const rect = currentTarget.getBoundingClientRect();
    box.style.display = 'block';
    box.style.left = `${rect.left}px`;
    box.style.top = `${rect.top}px`;
    box.style.width = `${rect.width}px`;
    box.style.height = `${rect.height}px`;

    const cs = window.getComputedStyle(currentTarget);
    const tag = currentTarget.tagName.toLowerCase();
    const idPart = currentTarget.id ? `#${currentTarget.id}` : '';
    const fontShort = cs.fontFamily.split(',')[0]?.replace(/["']/g, '') ?? cs.fontFamily;
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);

    tooltip.textContent = '';
    const line1 = document.createElement('div');
    const tagSpan = document.createElement('span');
    tagSpan.className = 'tag';
    tagSpan.textContent = `${tag}${idPart}`;
    const dimSpan = document.createElement('span');
    dimSpan.className = 'dim';
    dimSpan.textContent = `  ${w}×${h}`;
    line1.append(tagSpan, dimSpan);

    const line2 = document.createElement('div');
    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    swatch.style.backgroundColor = cs.color;
    const fontText = document.createTextNode(`${fontShort} · ${cs.fontSize} · Esc to cancel`);
    line2.append(swatch, fontText);

    tooltip.append(line1, line2);
    tooltip.style.display = 'block';

    const tipRect = tooltip.getBoundingClientRect();
    let tx = lastPointerX + 14;
    let ty = lastPointerY + 14;
    if (tx + tipRect.width > window.innerWidth - 8) {
      tx = Math.max(8, lastPointerX - tipRect.width - 14);
    }
    if (ty + tipRect.height > window.innerHeight - 8) {
      ty = Math.max(8, lastPointerY - tipRect.height - 14);
    }
    tooltip.style.left = `${tx}px`;
    tooltip.style.top = `${ty}px`;
  }

  function scheduleRender(): void {
    if (rafId === null) {
      rafId = window.requestAnimationFrame(renderHighlight);
    }
  }

  function onMouseMove(event: MouseEvent): void {
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    const el = document.elementFromPoint(event.clientX, event.clientY);
    if (!el || el === host) return;
    currentTarget = el;
    scheduleRender();
  }

  function onClick(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    event.stopImmediatePropagation();

    const target = currentTarget ?? document.elementFromPoint(event.clientX, event.clientY);
    if (target && target !== host) {
      const rect = target.getBoundingClientRect();
      const cs = window.getComputedStyle(target);
      const payload: InspectedElementData = {
        tagName: target.tagName.toLowerCase(),
        id: target.id || '',
        classList: Array.from(target.classList).slice(0, 6),
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        lineHeight: cs.lineHeight,
        color: cs.color,
        backgroundColor: cs.backgroundColor,
        width: Math.round(rect.width),
        height: Math.round(rect.height),
      };
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_ELEMENT_PICKED',
        payload,
      } satisfies RuntimeMessage);
    }
    cleanup(false);
  }

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cleanup(true);
    }
  }

  function onRuntimeMessage(message: RuntimeMessage): void {
    if (message?.type === 'DEVSIDE_STOP_INSPECT') {
      cleanup(false);
    }
  }

  function cleanup(notifyCancel: boolean): void {
    if (rafId !== null) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    }
    window.removeEventListener('mousemove', onMouseMove, true);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('keydown', onKeyDown, true);
    window.removeEventListener('scroll', scheduleRender, true);
    ext?.runtime?.onMessage?.removeListener(onRuntimeMessage);
    document.documentElement.style.cursor = prevCursor;
    host.remove();
    delete window.__devSideInspectorCleanup;

    if (notifyCancel) {
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_INSPECT_CANCELLED',
      } satisfies RuntimeMessage);
    }
  }

  window.addEventListener('mousemove', onMouseMove, true);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKeyDown, true);
  window.addEventListener('scroll', scheduleRender, true);
  ext?.runtime?.onMessage?.addListener(onRuntimeMessage);

  window.__devSideInspectorCleanup = () => cleanup(false);
})();
