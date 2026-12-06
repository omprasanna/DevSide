/**
 * CSS Layout & Spacing Debugger Content Script (IIFE).
 * Supports:
 *   1. Pesticide-style color-coded element outlines (zero layout shift)
 *   2. Horizontal overflow culprit finder + crimson highlights
 *   3. Floating Viewport & Tailwind/Bootstrap Breakpoint badge (Shadow DOM)
 *   4. Interactive Two-Element Pixel Spacing Ruler (click A, hover B, Esc to exit)
 */
import type {
  LayoutDebuggerConfig,
  LayoutMetricsPayload,
  OverflowCulprit,
  RuntimeMessage,
} from './extension/types';

declare global {
  interface Window {
    __devSideLayoutCleanup?: () => void;
    __devSideLayoutApply?: (config: LayoutDebuggerConfig) => void;
  }
}

(() => {
  if (typeof window.__devSideLayoutApply === 'function') {
    // Already injected; listeners stay active
    return;
  }

  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  let currentConfig: LayoutDebuggerConfig = {
    outlines: false,
    overflows: false,
    badge: false,
    ruler: false,
  };

  const OUTLINE_STYLE_ID = '__devside-layout-outlines';
  const OVERFLOW_CLASS = '__devside-overflow-mark';

  let badgeHost: HTMLDivElement | null = null;
  let badgeLabel: HTMLDivElement | null = null;

  // Ruler Shadow DOM
  let rulerHost: HTMLDivElement | null = null;
  let rulerBoxA: HTMLDivElement | null = null;
  let rulerBoxB: HTMLDivElement | null = null;
  let rulerGuideH: HTMLDivElement | null = null;
  let rulerGuideV: HTMLDivElement | null = null;
  let rulerLabel: HTMLDivElement | null = null;
  let elementA: Element | null = null;
  let elementB: Element | null = null;
  let rafId: number | null = null;

  function tailwindBreakpoint(w: number): string {
    if (w >= 1536) return '2xl';
    if (w >= 1280) return 'xl';
    if (w >= 1024) return 'lg';
    if (w >= 768) return 'md';
    if (w >= 640) return 'sm';
    return 'xs';
  }

  function bootstrapBreakpoint(w: number): string {
    if (w >= 1400) return 'xxl';
    if (w >= 1200) return 'xl';
    if (w >= 992) return 'lg';
    if (w >= 768) return 'md';
    if (w >= 576) return 'sm';
    return 'xs';
  }

  function selectorFor(el: Element): string {
    const tag = el.tagName.toLowerCase();
    const id = el.id ? `#${el.id}` : '';
    const cls = Array.from(el.classList)
      .filter((c) => !c.startsWith('__devside'))
      .slice(0, 2)
      .map((c) => `.${c}`)
      .join('');
    return `${tag}${id}${cls}`;
  }

  function setOutlines(enabled: boolean): void {
    const existing = document.getElementById(OUTLINE_STYLE_ID);
    if (!enabled) {
      existing?.remove();
      return;
    }
    if (existing) return;
    const style = document.createElement('style');
    style.id = OUTLINE_STYLE_ID;
    style.textContent = `
      body * { outline: 1px solid rgba(56, 189, 248, 0.45) !important; outline-offset: -1px; }
      header, nav, main, footer, section, article, aside { outline: 1px solid rgba(168, 85, 247, 0.7) !important; }
      a, button, input, select, textarea { outline: 1px solid rgba(16, 185, 129, 0.75) !important; }
      img, svg, video, canvas { outline: 1px solid rgba(245, 158, 11, 0.8) !important; }
      .${OVERFLOW_CLASS} { outline: 2px solid #f43f5e !important; background-color: rgba(244, 63, 94, 0.08) !important; }
    `;
    document.head.appendChild(style);
  }

  function scanOverflows(highlight: boolean): OverflowCulprit[] {
    document.querySelectorAll(`.${OVERFLOW_CLASS}`).forEach((el) => el.classList.remove(OVERFLOW_CLASS));
    const docWidth = document.documentElement.clientWidth;
    const culprits: OverflowCulprit[] = [];
    const elements = document.querySelectorAll('body *');
    const limit = Math.min(elements.length, 2500);

    for (let i = 0; i < limit; i++) {
      const el = elements[i];
      if (el.id.startsWith('__devside')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const overRight = r.right - docWidth;
      const overLeft = -r.left;
      const overflowPx = Math.round(Math.max(overRight, overLeft));
      if (overflowPx > 1) {
        if (highlight) el.classList.add(OVERFLOW_CLASS);
        if (culprits.length < 25) {
          culprits.push({
            selector: selectorFor(el),
            overflowPx,
            width: Math.round(r.width),
          });
        }
      }
    }

    if (highlight && culprits.length > 0 && !document.getElementById('__devside-overflow-style')) {
      const st = document.createElement('style');
      st.id = '__devside-overflow-style';
      st.textContent = `.${OVERFLOW_CLASS} { outline: 2px solid #f43f5e !important; box-shadow: inset 0 0 0 2px rgba(244,63,94,0.35) !important; }`;
      document.head.appendChild(st);
    } else if (!highlight) {
      document.getElementById('__devside-overflow-style')?.remove();
    }

    return culprits;
  }

  function updateBadgeText(): void {
    if (!badgeLabel) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Number((window.devicePixelRatio || 1).toFixed(2));
    badgeLabel.textContent = `${w} × ${h}px · ${dpr}x · TW:${tailwindBreakpoint(w)} · BS:${bootstrapBreakpoint(w)}`;
  }

  function setBadge(enabled: boolean): void {
    if (!enabled) {
      badgeHost?.remove();
      badgeHost = null;
      badgeLabel = null;
      return;
    }
    if (badgeHost) {
      updateBadgeText();
      return;
    }
    badgeHost = document.createElement('div');
    badgeHost.id = '__devside-breakpoint-badge';
    badgeHost.style.cssText = 'position:fixed;bottom:12px;right:12px;z-index:2147483647;pointer-events:none;';
    const shadow = badgeHost.attachShadow({ mode: 'closed' });
    badgeLabel = document.createElement('div');
    badgeLabel.style.cssText = `
      background:#0f172a;
      color:#38bdf8;
      border:1px solid rgba(56,189,248,0.5);
      border-radius:999px;
      padding:5px 11px;
      font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
      box-shadow:0 8px 22px rgba(0,0,0,0.45);
      white-space:nowrap;
    `;
    shadow.appendChild(badgeLabel);
    document.documentElement.appendChild(badgeHost);
    updateBadgeText();
  }

  // --- Two-element Spacing Ruler ---
  function renderRuler(): void {
    rafId = null;
    if (!rulerBoxA || !rulerBoxB || !rulerGuideH || !rulerGuideV || !rulerLabel) return;

    const place = (box: HTMLDivElement, r: DOMRect | null) => {
      if (!r) {
        box.style.display = 'none';
        return;
      }
      box.style.display = 'block';
      box.style.left = `${r.left}px`;
      box.style.top = `${r.top}px`;
      box.style.width = `${r.width}px`;
      box.style.height = `${r.height}px`;
    };

    const rectA = elementA?.isConnected ? elementA.getBoundingClientRect() : null;
    const rectB = elementB?.isConnected ? elementB.getBoundingClientRect() : null;

    place(rulerBoxA, rectA);
    place(rulerBoxB, rectB);

    if (!rectA || !rectB || elementA === elementB) {
      rulerGuideH.style.display = 'none';
      rulerGuideV.style.display = 'none';
      rulerLabel.style.display = 'block';
      rulerLabel.textContent = rectA
        ? 'Element A pinned · Hover another element to measure gap · Esc to exit'
        : 'Click Element A to pin · Esc to exit ruler';
      return;
    }

    // Compute shortest horizontal and vertical gaps between A and B
    const hGap =
      rectB.left >= rectA.right
        ? Math.round(rectB.left - rectA.right)
        : rectA.left >= rectB.right
          ? Math.round(rectA.left - rectB.right)
          : Math.round(Math.abs(rectB.left - rectA.left));

    const vGap =
      rectB.top >= rectA.bottom
        ? Math.round(rectB.top - rectA.bottom)
        : rectA.top >= rectB.bottom
          ? Math.round(rectA.top - rectB.bottom)
          : Math.round(Math.abs(rectB.top - rectA.top));

    // Draw horizontal connector line
    const midY = (Math.max(rectA.top, rectB.top) + Math.min(rectA.bottom, rectB.bottom)) / 2 || (rectA.top + rectB.top) / 2;
    const hx1 = rectB.left >= rectA.right ? rectA.right : rectA.left >= rectB.right ? rectB.right : Math.min(rectA.left, rectB.left);
    const hx2 = rectB.left >= rectA.right ? rectB.left : rectA.left >= rectB.right ? rectA.left : Math.max(rectA.left, rectB.left);
    rulerGuideH.style.display = hx2 - hx1 > 1 ? 'block' : 'none';
    rulerGuideH.style.left = `${hx1}px`;
    rulerGuideH.style.top = `${Math.max(4, Math.min(window.innerHeight - 4, midY))}px`;
    rulerGuideH.style.width = `${Math.max(0, hx2 - hx1)}px`;

    // Draw vertical connector line
    const midX = (Math.max(rectA.left, rectB.left) + Math.min(rectA.right, rectB.right)) / 2 || (rectA.left + rectB.left) / 2;
    const vy1 = rectB.top >= rectA.bottom ? rectA.bottom : rectA.top >= rectB.bottom ? rectB.bottom : Math.min(rectA.top, rectB.top);
    const vy2 = rectB.top >= rectA.bottom ? rectB.top : rectA.top >= rectB.bottom ? rectA.top : Math.max(rectA.top, rectB.top);
    rulerGuideV.style.display = vy2 - vy1 > 1 ? 'block' : 'none';
    rulerGuideV.style.left = `${Math.max(4, Math.min(window.innerWidth - 4, midX))}px`;
    rulerGuideV.style.top = `${vy1}px`;
    rulerGuideV.style.height = `${Math.max(0, vy2 - vy1)}px`;

    rulerLabel.style.display = 'block';
    rulerLabel.textContent = `ΔX: ${hGap}px · ΔY: ${vGap}px  |  A(${Math.round(rectA.width)}×${Math.round(rectA.height)}) ↔ B(${Math.round(rectB.width)}×${Math.round(rectB.height)}) · Esc`;
  }

  function scheduleRuler(): void {
    if (rafId === null) {
      rafId = window.requestAnimationFrame(renderRuler);
    }
  }

  function onRulerMove(e: MouseEvent): void {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el.id.startsWith('__devside')) return;
    elementB = el;
    scheduleRuler();
  }

  function onRulerClick(e: MouseEvent): void {
    e.preventDefault();
    e.stopPropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el.id.startsWith('__devside')) return;
    elementA = el;
    scheduleRuler();
  }

  function onRulerKey(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      currentConfig = { ...currentConfig, ruler: false };
      setRuler(false);
      void ext?.runtime?.sendMessage({
        type: 'DEVSIDE_LAYOUT_RULER_STOPPED',
      } satisfies RuntimeMessage);
    }
  }

  function setRuler(enabled: boolean): void {
    if (!enabled) {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
      window.removeEventListener('mousemove', onRulerMove, true);
      window.removeEventListener('click', onRulerClick, true);
      window.removeEventListener('keydown', onRulerKey, true);
      rulerHost?.remove();
      rulerHost = null;
      rulerBoxA = null;
      rulerBoxB = null;
      rulerGuideH = null;
      rulerGuideV = null;
      rulerLabel = null;
      elementA = null;
      elementB = null;
      return;
    }

    if (rulerHost) return;
    rulerHost = document.createElement('div');
    rulerHost.id = '__devside-ruler-host';
    rulerHost.style.cssText = 'position:fixed;inset:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    const shadow = rulerHost.attachShadow({ mode: 'closed' });

    rulerBoxA = document.createElement('div');
    rulerBoxA.style.cssText = 'position:fixed;border:2px solid #6366f1;background:rgba(99,102,241,0.14);pointer-events:none;display:none;box-sizing:border-box;';
    rulerBoxB = document.createElement('div');
    rulerBoxB.style.cssText = 'position:fixed;border:2px solid #06b6d4;background:rgba(6,182,212,0.14);pointer-events:none;display:none;box-sizing:border-box;';
    rulerGuideH = document.createElement('div');
    rulerGuideH.style.cssText = 'position:fixed;height:2px;background:#f43f5e;pointer-events:none;display:none;';
    rulerGuideV = document.createElement('div');
    rulerGuideV.style.cssText = 'position:fixed;width:2px;background:#f43f5e;pointer-events:none;display:none;';
    rulerLabel = document.createElement('div');
    rulerLabel.style.cssText = `
      position:fixed;top:12px;left:50%;transform:translateX(-50%);
      background:#0f172a;color:#f8fafc;border:1px solid rgba(244,63,94,0.6);
      border-radius:999px;padding:6px 14px;
      font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
      box-shadow:0 8px 24px rgba(0,0,0,0.45);pointer-events:none;white-space:nowrap;
    `;
    rulerLabel.textContent = 'Click Element A to pin · Esc to exit ruler';

    shadow.append(rulerBoxA, rulerBoxB, rulerGuideH, rulerGuideV, rulerLabel);
    document.documentElement.appendChild(rulerHost);

    window.addEventListener('mousemove', onRulerMove, true);
    window.addEventListener('click', onRulerClick, true);
    window.addEventListener('keydown', onRulerKey, true);
  }

  function emitMetrics(overflows: OverflowCulprit[]): void {
    const payload: LayoutMetricsPayload = {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      dpr: Number((window.devicePixelRatio || 1).toFixed(2)),
      overflows,
    };
    void ext?.runtime?.sendMessage({
      type: 'DEVSIDE_LAYOUT_METRICS',
      payload,
    } satisfies RuntimeMessage);
  }

  function applyConfig(config: LayoutDebuggerConfig): void {
    currentConfig = config;
    setOutlines(config.outlines);
    const culprits = scanOverflows(config.overflows);
    setBadge(config.badge);
    setRuler(config.ruler);
    emitMetrics(culprits);
  }

  function onResize(): void {
    if (currentConfig.badge) updateBadgeText();
    if (currentConfig.overflows || currentConfig.badge) {
      const culprits = scanOverflows(currentConfig.overflows);
      emitMetrics(culprits);
    }
  }

  function onMessage(msg: RuntimeMessage): void {
    if (msg?.type === 'DEVSIDE_LAYOUT_STATE') {
      applyConfig(msg.config);
    }
  }

  window.addEventListener('resize', onResize);
  ext?.runtime?.onMessage?.addListener(onMessage);

  window.__devSideLayoutApply = applyConfig;
  window.__devSideLayoutCleanup = () => {
    applyConfig({ outlines: false, overflows: false, badge: false, ruler: false });
    window.removeEventListener('resize', onResize);
    ext?.runtime?.onMessage?.removeListener(onMessage);
    delete window.__devSideLayoutApply;
    delete window.__devSideLayoutCleanup;
  };
})();
