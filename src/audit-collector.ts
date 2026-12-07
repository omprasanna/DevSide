/**
 * Cross-browser Lighthouse Page Audit Collector (Edge, Firefox, Chrome).
 * Collects Performance/CWV, Accessibility, Best Practices, and SEO signals
 * directly from the active tab and supports pulsing/highlighting offending elements.
 */
import { largestClsSessionWindow, type ContrastSample, type PageAuditSnapshot } from './utils/audit';
import type { RuntimeMessage } from './extension/types';

declare global {
  interface Window {
    __devSideAuditHighlightBound?: boolean;
  }
}

(() => {
  const ext =
    (globalThis as unknown as { browser?: typeof chrome }).browser ??
    (globalThis as unknown as { chrome?: typeof chrome }).chrome;

  function buildSelector(el: Element): string {
    if (el.id && /^[a-zA-Z][\w-]*$/.test(el.id)) {
      return `#${el.id}`;
    }
    const parts: string[] = [];
    let cur: Element | null = el;
    let depth = 0;
    while (cur && cur.nodeType === 1 && depth < 4) {
      const tag = cur.tagName.toLowerCase();
      if (tag === 'html' || tag === 'body') {
        parts.unshift(tag);
        break;
      }
      const parent: Element | null = cur.parentElement;
      if (parent) {
        const sameTag = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
        if (sameTag.length > 1) {
          const index = sameTag.indexOf(cur) + 1;
          parts.unshift(`${tag}:nth-of-type(${index})`);
        } else {
          parts.unshift(tag);
        }
      } else {
        parts.unshift(tag);
      }
      cur = parent;
      depth++;
    }
    return parts.join(' > ');
  }

  function resolveEffectiveBg(el: Element): string {
    let cur: Element | null = el;
    while (cur) {
      const bg = window.getComputedStyle(cur).backgroundColor;
      if (bg && bg !== 'transparent' && !/^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(bg)) {
        return bg;
      }
      cur = cur.parentElement;
    }
    return 'rgb(255, 255, 255)';
  }

  function computeMaxDomDepth(root: Element): number {
    let maxDepth = 0;
    const stack: Array<{ el: Element; depth: number }> = [{ el: root, depth: 1 }];
    let visited = 0;
    while (stack.length > 0 && visited < 4000) {
      const { el, depth } = stack.pop()!;
      visited++;
      if (depth > maxDepth) maxDepth = depth;
      for (let i = 0; i < el.children.length; i++) {
        stack.push({ el: el.children[i], depth: depth + 1 });
      }
    }
    return maxDepth;
  }

  function pulseElement(selector: string): void {
    let target: Element | null = null;
    try {
      target = document.querySelector(selector);
    } catch {
      return;
    }
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });

    const existing = document.getElementById('__devside-audit-pulse');
    existing?.remove();

    const host = document.createElement('div');
    host.id = '__devside-audit-pulse';
    host.style.cssText = 'position:fixed;inset:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
    const shadow = host.attachShadow({ mode: 'closed' });
    const box = document.createElement('div');

    const positionBox = () => {
      const r = target!.getBoundingClientRect();
      box.style.cssText = `
        position:fixed;
        left:${r.left - 2}px;
        top:${r.top - 2}px;
        width:${Math.max(12, r.width + 4)}px;
        height:${Math.max(12, r.height + 4)}px;
        border:3px solid #f43f5e;
        background:rgba(244,63,94,0.18);
        border-radius:4px;
        box-shadow:0 0 0 4px rgba(244,63,94,0.28);
        pointer-events:none;
        transition:opacity 0.4s ease;
      `;
    };

    shadow.appendChild(box);
    document.documentElement.appendChild(host);
    positionBox();
    window.setTimeout(positionBox, 350);
    window.setTimeout(() => {
      box.style.opacity = '0';
    }, 2200);
    window.setTimeout(() => host.remove(), 2700);
  }

  if (!window.__devSideAuditHighlightBound) {
    window.__devSideAuditHighlightBound = true;
    ext?.runtime?.onMessage?.addListener((msg: RuntimeMessage) => {
      if (msg?.type === 'DEVSIDE_HIGHLIGHT_SELECTOR' && msg.selector) {
        pulseElement(msg.selector);
      }
    });
  }

  // --- Collect buffered LCP & CLS ---
  let lcpMs: number | null = null;
  let clsValue: number | null = null;

  try {
    const lcpEntries: PerformanceEntry[] = [];
    const lcpObs = new PerformanceObserver((list) => {
      lcpEntries.push(...list.getEntries());
    });
    lcpObs.observe({ type: 'largest-contentful-paint', buffered: true });
    lcpEntries.push(...lcpObs.takeRecords());
    lcpObs.disconnect();
    if (lcpEntries.length > 0) {
      lcpMs = lcpEntries[lcpEntries.length - 1].startTime;
    }
  } catch {
    // Browser may not support buffered LCP entries
  }

  try {
    const shifts: Array<{ startTime: number; value: number }> = [];
    const collectShifts = (list: PerformanceEntryList) => {
      for (const entry of list as Array<
        PerformanceEntry & { hadRecentInput?: boolean; value?: number }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          shifts.push({ startTime: entry.startTime, value: entry.value });
        }
      }
    };
    const clsObs = new PerformanceObserver((list) => collectShifts(list.getEntries()));
    clsObs.observe({ type: 'layout-shift', buffered: true });
    collectShifts(clsObs.takeRecords());
    clsObs.disconnect();
    clsValue = largestClsSessionWindow(shifts);
  } catch {
    clsValue = null;
  }

  // --- Navigation, Paint & Resources ---
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const paintEntries = performance.getEntriesByType('paint');
  const fcpEntry = paintEntries.find((e) => e.name === 'first-contentful-paint');
  const resources = performance.getEntriesByType('resource') as PerformanceResourceTiming[];

  let totalTransferBytes = 0;
  const mixedContentUrls: string[] = [];
  const isHttps = window.location.protocol === 'https:';

  for (const r of resources) {
    if (typeof r.transferSize === 'number' && r.transferSize > 0) {
      totalTransferBytes += r.transferSize;
    }
    if (isHttps && r.name.startsWith('http://')) {
      mixedContentUrls.push(r.name);
    }
  }

  const head = document.head;
  const renderBlockingScripts = head
    ? head.querySelectorAll('script[src]:not([async]):not([defer]):not([type="module"])').length
    : 0;
  const renderBlockingStylesheets = head
    ? head.querySelectorAll('link[rel="stylesheet"]:not([media="print"])').length
    : 0;

  // --- Images ---
  const allImgs = Array.from(document.querySelectorAll('img')).slice(0, 200);
  const missingAltImages: string[] = [];
  const brokenImages: string[] = [];
  const oversizedImages: string[] = [];
  const unsizedImages: string[] = [];
  let unlazyImages = 0;

  for (const img of allImgs) {
    const sel = buildSelector(img);
    const role = img.getAttribute('role');
    if (!img.hasAttribute('alt') && role !== 'presentation' && role !== 'none') {
      missingAltImages.push(sel);
    }
    if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) {
      brokenImages.push(sel);
    }
    const rect = img.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      if (img.naturalWidth > rect.width * 2.2 && img.naturalWidth > 400) {
        oversizedImages.push(sel);
      }
      if (!img.hasAttribute('width') && !img.hasAttribute('height')) {
        unsizedImages.push(sel);
      }
      if (rect.top > window.innerHeight * 1.2 && img.getAttribute('loading') !== 'lazy') {
        unlazyImages++;
      }
    }
  }

  // --- Accessibility ---
  const inputs = Array.from(
    document.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), select, textarea'),
  ).slice(0, 120);
  const unlabeledInputs: string[] = [];
  for (const input of inputs) {
    const id = input.getAttribute('id');
    const hasForLabel = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
    const wrappedInLabel = Boolean(input.closest('label'));
    const hasAria = Boolean(input.getAttribute('aria-label') || input.getAttribute('aria-labelledby'));
    if (!hasForLabel && !wrappedInLabel && !hasAria) {
      unlabeledInputs.push(buildSelector(input));
    }
  }

  const emptyButtons: string[] = [];
  for (const btn of Array.from(document.querySelectorAll('button')).slice(0, 120)) {
    const text = (btn.textContent ?? '').trim();
    const aria = btn.getAttribute('aria-label') || btn.getAttribute('aria-labelledby') || btn.getAttribute('title');
    if (!text && !aria) emptyButtons.push(buildSelector(btn));
  }

  const emptyLinks: string[] = [];
  const vagueLinks: string[] = [];
  const unsafeBlankLinks: string[] = [];
  const VAGUE_RE = /^(click here|here|more|read more|learn more|link)$/i;

  for (const link of Array.from(document.querySelectorAll('a[href]')).slice(0, 200)) {
    const text = (link.textContent ?? '').trim();
    const aria = link.getAttribute('aria-label') || link.getAttribute('title');
    const imgAlt = link.querySelector('img[alt]')?.getAttribute('alt')?.trim();
    const accessibleName = text || aria || imgAlt || '';
    const sel = buildSelector(link);

    if (!accessibleName) {
      emptyLinks.push(sel);
    } else if (VAGUE_RE.test(accessibleName)) {
      vagueLinks.push(sel);
    }

    if (link.getAttribute('target') === '_blank') {
      const rel = (link.getAttribute('rel') ?? '').toLowerCase();
      if (!rel.includes('noopener') && !rel.includes('noreferrer')) {
        unsafeBlankLinks.push(sel);
      }
    }
  }

  // Heading hierarchy
  const headings = Array.from(document.querySelectorAll('h1,h2,h3,h4,h5,h6')).slice(0, 120);
  const skippedHeadings: string[] = [];
  let prevLevel = 0;
  for (const h of headings) {
    const level = Number(h.tagName.slice(1));
    if (prevLevel > 0 && level > prevLevel + 1) {
      skippedHeadings.push(buildSelector(h));
    }
    prevLevel = level;
  }

  // Duplicate IDs
  const idCounts = new Map<string, number>();
  for (const el of Array.from(document.querySelectorAll('[id]')).slice(0, 500)) {
    const id = el.id;
    if (id) idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  const duplicateIds = Array.from(idCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([id]) => `#${id}`);

  // Sample text elements for WCAG contrast
  const contrastSamples: ContrastSample[] = [];
  const textCandidates = Array.from(
    document.querySelectorAll('p, h1, h2, h3, h4, a, button, li, label, span'),
  ).slice(0, 160);
  for (const el of textCandidates) {
    if (contrastSamples.length >= 40) break;
    const text = (el.textContent ?? '').trim();
    if (!text || text.length < 2) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 4 || rect.height < 4) continue;
    const cs = window.getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) === 0) continue;
    contrastSamples.push({
      selector: buildSelector(el),
      text: text.slice(0, 40),
      color: cs.color,
      backgroundColor: resolveEffectiveBg(el),
      fontSizePx: Number.parseFloat(cs.fontSize) || 16,
      fontWeight: Number.parseInt(cs.fontWeight, 10) || 400,
    });
  }

  // Best practices
  const deprecatedTags = Array.from(
    document.querySelectorAll('font, center, marquee, blink, strike, big, frameset'),
  )
    .slice(0, 20)
    .map((el) => el.tagName.toLowerCase());

  const allScripts = Array.from(document.querySelectorAll('script'));
  let inlineScripts = 0;
  let thirdPartyScripts = 0;
  for (const sc of allScripts) {
    const src = sc.getAttribute('src');
    if (!src) {
      if ((sc.textContent ?? '').trim().length > 0 && sc.type !== 'application/ld+json') {
        inlineScripts++;
      }
    } else {
      try {
        const u = new URL(src, window.location.href);
        if (u.origin !== window.location.origin) thirdPartyScripts++;
      } catch {
        // ignore
      }
    }
  }

  // SEO
  const getMeta = (sel: string) => document.querySelector(sel)?.getAttribute('content')?.trim() ?? '';
  const jsonLdScripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]'));
  let invalidJsonLdCount = 0;
  for (const s of jsonLdScripts) {
    try {
      JSON.parse(s.textContent ?? '');
    } catch {
      invalidJsonLdCount++;
    }
  }

  const snapshot: PageAuditSnapshot = {
    url: window.location.href,
    title: document.title || '',
    collectedAt: Date.now(),
    performance: {
      ttfbMs: nav ? Math.max(0, nav.responseStart - nav.requestStart) : null,
      fcpMs: fcpEntry ? fcpEntry.startTime : null,
      lcpMs,
      cls: clsValue,
      domContentLoadedMs: nav ? Math.max(0, nav.domContentLoadedEventEnd) : null,
      loadMs: nav && nav.loadEventEnd > 0 ? Math.max(0, nav.loadEventEnd) : null,
      domNodes: document.getElementsByTagName('*').length,
      maxDomDepth: computeMaxDomDepth(document.documentElement),
      renderBlockingScripts,
      renderBlockingStylesheets,
      totalRequests: resources.length,
      totalTransferBytes,
      oversizedImages,
      unsizedImages,
      unlazyImages,
    },
    accessibility: {
      htmlLang: document.documentElement.getAttribute('lang') ?? '',
      missingAltImages,
      unlabeledInputs,
      emptyButtons,
      emptyLinks,
      skippedHeadings,
      duplicateIds,
      hasMainLandmark: Boolean(document.querySelector('main, [role="main"]')),
      smallTapTargets: [],
      contrastSamples,
    },
    bestPractices: {
      isHttps,
      hasDoctype: document.doctype !== null,
      mixedContentUrls,
      unsafeBlankLinks,
      brokenImages,
      deprecatedTags,
      inlineScripts,
      hasCspMeta: Boolean(document.querySelector('meta[http-equiv="Content-Security-Policy" i]')),
      thirdPartyScripts,
    },
    seo: {
      titleLength: (document.title || '').trim().length,
      metaDescription: getMeta('meta[name="description" i]'),
      hasViewport: Boolean(document.querySelector('meta[name="viewport" i]')),
      canonicalHref: document.querySelector('link[rel="canonical" i]')?.getAttribute('href') ?? '',
      h1Count: document.querySelectorAll('h1').length,
      robotsContent: getMeta('meta[name="robots" i]'),
      vagueLinks,
      hasOgTitle: Boolean(getMeta('meta[property="og:title"]')),
      hasOgDescription: Boolean(getMeta('meta[property="og:description"]')),
      hasOgImage: Boolean(getMeta('meta[property="og:image"]')),
      hasTwitterCard: Boolean(getMeta('meta[name="twitter:card"]')),
      jsonLdCount: jsonLdScripts.length,
      invalidJsonLdCount,
    },
  };

  void ext?.runtime?.sendMessage({
    type: 'DEVSIDE_AUDIT_SNAPSHOT',
    payload: snapshot,
  } satisfies RuntimeMessage);
})();
