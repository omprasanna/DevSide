import { contrastRatio, parseCssColorToHex, hexToRgb } from './color';

export type AuditCategoryId = 'performance' | 'accessibility' | 'best-practices' | 'seo';
export type AuditStatus = 'pass' | 'warn' | 'fail';

export interface AuditCheck {
  id: string;
  category: AuditCategoryId;
  title: string;
  status: AuditStatus;
  score: number; // 0..100
  weight: number;
  summary: string;
  detail?: string;
  selectors?: string[];
}

export interface ContrastSample {
  selector: string;
  text: string;
  color: string;
  backgroundColor: string;
  fontSizePx: number;
  fontWeight: number;
}

export interface PageAuditSnapshot {
  url: string;
  title: string;
  collectedAt: number;
  performance: {
    ttfbMs: number | null;
    fcpMs: number | null;
    lcpMs: number | null;
    cls: number | null;
    domContentLoadedMs: number | null;
    loadMs: number | null;
    domNodes: number;
    maxDomDepth: number;
    renderBlockingScripts: number;
    renderBlockingStylesheets: number;
    totalRequests: number;
    totalTransferBytes: number;
    oversizedImages: string[];
    unsizedImages: string[];
    unlazyImages: number;
  };
  accessibility: {
    htmlLang: string;
    missingAltImages: string[];
    unlabeledInputs: string[];
    emptyButtons: string[];
    emptyLinks: string[];
    skippedHeadings: string[];
    duplicateIds: string[];
    hasMainLandmark: boolean;
    smallTapTargets: string[];
    contrastSamples: ContrastSample[];
  };
  bestPractices: {
    isHttps: boolean;
    hasDoctype: boolean;
    mixedContentUrls: string[];
    unsafeBlankLinks: string[];
    brokenImages: string[];
    deprecatedTags: string[];
    inlineScripts: number;
    hasCspMeta: boolean;
    thirdPartyScripts: number;
  };
  seo: {
    titleLength: number;
    metaDescription: string;
    hasViewport: boolean;
    canonicalHref: string;
    h1Count: number;
    robotsContent: string;
    vagueLinks: string[];
    hasOgTitle: boolean;
    hasOgDescription: boolean;
    hasOgImage: boolean;
    hasTwitterCard: boolean;
    jsonLdCount: number;
    invalidJsonLdCount: number;
  };
}

export interface AuditReport {
  url: string;
  title: string;
  collectedAt: number;
  scores: Record<AuditCategoryId, number>;
  vitals: {
    ttfbMs: number | null;
    fcpMs: number | null;
    lcpMs: number | null;
    cls: number | null;
    loadMs: number | null;
    domNodes: number;
    totalTransferBytes: number;
  };
  checks: AuditCheck[];
}

function clampScore(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export interface LayoutShiftEntry {
  startTime: number;
  value: number;
}

/**
 * Cumulative Layout Shift is the largest session window: consecutive shifts
 * separated by less than one second, spanning at most five seconds. Summing
 * every shift over the page lifetime overstates CLS.
 */
export function largestClsSessionWindow(entries: readonly LayoutShiftEntry[]): number {
  const sorted = [...entries].sort((a, b) => a.startTime - b.startTime);
  let best = 0;
  let windowValue = 0;
  let windowStart = 0;
  let lastShift = 0;
  let hasWindow = false;

  for (const entry of sorted) {
    const continuesWindow =
      hasWindow && entry.startTime - lastShift < 1000 && entry.startTime - windowStart < 5000;
    if (continuesWindow) {
      windowValue += entry.value;
    } else {
      windowStart = entry.startTime;
      windowValue = entry.value;
      hasWindow = true;
    }
    lastShift = entry.startTime;
    if (windowValue > best) best = windowValue;
  }

  return best;
}

function scoreThreshold(value: number | null, good: number, poor: number): { status: AuditStatus; score: number } {
  if (value === null) return { status: 'warn', score: 0 };
  if (value <= good) return { status: 'pass', score: 100 };
  if (value >= poor) return { status: 'fail', score: 20 };
  const ratio = (value - good) / (poor - good);
  const score = clampScore(100 - ratio * 70);
  return { status: score >= 75 ? 'pass' : 'warn', score };
}

export function scorePageAudit(snapshot: PageAuditSnapshot): AuditReport {
  const checks: AuditCheck[] = [];
  const p = snapshot.performance;
  const a = snapshot.accessibility;
  const b = snapshot.bestPractices;
  const s = snapshot.seo;

  // --- PERFORMANCE ---
  {
    const ttfb = scoreThreshold(p.ttfbMs, 800, 1800);
    checks.push({
      id: 'perf-ttfb',
      category: 'performance',
      title: 'Time to First Byte (TTFB)',
      ...ttfb,
      weight: p.ttfbMs !== null ? 2 : 0,
      summary: p.ttfbMs !== null ? `${Math.round(p.ttfbMs)} ms` : 'Not available',
      detail: 'Good ≤ 800 ms, Needs Improvement ≤ 1800 ms.',
    });

    const fcp = scoreThreshold(p.fcpMs, 1800, 3000);
    checks.push({
      id: 'perf-fcp',
      category: 'performance',
      title: 'First Contentful Paint (FCP)',
      ...fcp,
      weight: p.fcpMs !== null ? 2 : 0,
      summary: p.fcpMs !== null ? `${Math.round(p.fcpMs)} ms` : 'Not measured',
      detail: 'Good ≤ 1800 ms, Poor > 3000 ms.',
    });

    const lcp = scoreThreshold(p.lcpMs, 2500, 4000);
    checks.push({
      id: 'perf-lcp',
      category: 'performance',
      title: 'Largest Contentful Paint (LCP)',
      ...lcp,
      weight: p.lcpMs !== null ? 3 : 0,
      summary: p.lcpMs !== null ? `${Math.round(p.lcpMs)} ms` : 'Not reported yet',
      detail: 'Core Web Vital: Good ≤ 2.5 s, Poor > 4.0 s.',
    });

    const cls = scoreThreshold(p.cls, 0.1, 0.25);
    checks.push({
      id: 'perf-cls',
      category: 'performance',
      title: 'Cumulative Layout Shift (CLS)',
      ...cls,
      weight: p.cls !== null ? 3 : 0,
      summary: p.cls !== null ? p.cls.toFixed(3) : 'Not measured',
      detail: 'Core Web Vital: Good ≤ 0.10, Poor > 0.25.',
    });

    const domStatus: AuditStatus = p.domNodes <= 1500 ? 'pass' : p.domNodes <= 3000 ? 'warn' : 'fail';
    checks.push({
      id: 'perf-dom-size',
      category: 'performance',
      title: 'DOM Size & Depth',
      status: domStatus,
      score: domStatus === 'pass' ? 100 : domStatus === 'warn' ? 65 : 30,
      weight: 2,
      summary: `${p.domNodes.toLocaleString()} nodes (max depth ${p.maxDomDepth})`,
      detail: 'Keep DOM nodes under 1,500 and nesting depth under 32 for fast style/layout.',
    });

    const blockingTotal = p.renderBlockingScripts + p.renderBlockingStylesheets;
    const blockingStatus: AuditStatus = blockingTotal <= 2 ? 'pass' : blockingTotal <= 5 ? 'warn' : 'fail';
    checks.push({
      id: 'perf-render-blocking',
      category: 'performance',
      title: 'Render-Blocking Head Resources',
      status: blockingStatus,
      score: blockingStatus === 'pass' ? 100 : blockingStatus === 'warn' ? 65 : 30,
      weight: 2,
      summary: `${p.renderBlockingScripts} sync scripts, ${p.renderBlockingStylesheets} stylesheets`,
      detail: 'Use defer/async on scripts and inline critical CSS where possible.',
    });

    const imgIssues = p.oversizedImages.length + p.unsizedImages.length;
    const imgStatus: AuditStatus = imgIssues === 0 ? 'pass' : imgIssues <= 3 ? 'warn' : 'fail';
    checks.push({
      id: 'perf-images',
      category: 'performance',
      title: 'Image Sizing & Layout Stability',
      status: imgStatus,
      score: imgStatus === 'pass' ? 100 : imgStatus === 'warn' ? 65 : 30,
      weight: 2,
      summary:
        imgIssues === 0
          ? 'All checked images properly sized'
          : `${p.oversizedImages.length} oversized, ${p.unsizedImages.length} missing width/height`,
      detail: p.unlazyImages > 0 ? `${p.unlazyImages} offscreen images lack loading="lazy".` : undefined,
      selectors: [...p.oversizedImages, ...p.unsizedImages].slice(0, 8),
    });
  }

  // --- ACCESSIBILITY ---
  {
    const hasLang = a.htmlLang.trim().length > 0;
    checks.push({
      id: 'a11y-html-lang',
      category: 'accessibility',
      title: 'Document Language (<html lang>)',
      status: hasLang ? 'pass' : 'fail',
      score: hasLang ? 100 : 0,
      weight: 2,
      summary: hasLang ? `lang="${a.htmlLang}"` : 'Missing lang attribute on <html>',
    });

    const altOk = a.missingAltImages.length === 0;
    checks.push({
      id: 'a11y-img-alt',
      category: 'accessibility',
      title: 'Image Alt Attributes',
      status: altOk ? 'pass' : 'fail',
      score: altOk ? 100 : Math.max(10, 55 - a.missingAltImages.length * 10),
      weight: 3,
      summary: altOk ? 'All checked images have alt text' : `${a.missingAltImages.length} images missing alt`,
      selectors: a.missingAltImages.slice(0, 8),
    });

    const formOk = a.unlabeledInputs.length === 0;
    checks.push({
      id: 'a11y-form-labels',
      category: 'accessibility',
      title: 'Form Control Labels',
      status: formOk ? 'pass' : 'fail',
      score: formOk ? 100 : Math.max(10, 55 - a.unlabeledInputs.length * 10),
      weight: 3,
      summary: formOk ? 'All form controls labeled' : `${a.unlabeledInputs.length} inputs missing accessible label`,
      selectors: a.unlabeledInputs.slice(0, 8),
    });

    const interactiveMissing = [...a.emptyButtons, ...a.emptyLinks];
    checks.push({
      id: 'a11y-interactive-names',
      category: 'accessibility',
      title: 'Accessible Button & Link Names',
      status: interactiveMissing.length === 0 ? 'pass' : 'fail',
      score: interactiveMissing.length === 0 ? 100 : Math.max(10, 55 - interactiveMissing.length * 10),
      weight: 3,
      summary:
        interactiveMissing.length === 0
          ? 'All buttons and links have accessible names'
          : `${a.emptyButtons.length} buttons, ${a.emptyLinks.length} links lack text/aria-label`,
      selectors: interactiveMissing.slice(0, 8),
    });

    // WCAG Contrast checks across collected text samples
    const lowContrastSelectors: string[] = [];
    for (const sample of a.contrastSamples) {
      const fgHex = parseCssColorToHex(sample.color);
      const bgHex = parseCssColorToHex(sample.backgroundColor);
      if (!fgHex || !bgHex) continue;
      const fg = hexToRgb(fgHex);
      const bg = hexToRgb(bgHex);
      if (!fg || !bg) continue;
      const res = contrastRatio(fg, bg);
      const isLarge = sample.fontSizePx >= 24 || (sample.fontSizePx >= 18.66 && sample.fontWeight >= 700);
      const minRatio = isLarge ? 3.0 : 4.5;
      if (res.ratio < minRatio) {
        lowContrastSelectors.push(sample.selector);
      }
    }
    checks.push({
      id: 'a11y-contrast',
      category: 'accessibility',
      title: 'WCAG Text Color Contrast (AA)',
      status: lowContrastSelectors.length === 0 ? 'pass' : lowContrastSelectors.length <= 2 ? 'warn' : 'fail',
      score: lowContrastSelectors.length === 0 ? 100 : Math.max(15, 55 - lowContrastSelectors.length * 10),
      weight: 3,
      summary:
        lowContrastSelectors.length === 0
          ? `All ${a.contrastSamples.length} sampled text nodes pass AA`
          : `${lowContrastSelectors.length} text elements below WCAG AA contrast`,
      selectors: lowContrastSelectors.slice(0, 8),
    });

    checks.push({
      id: 'a11y-headings-landmarks',
      category: 'accessibility',
      title: 'Heading Order & <main> Landmark',
      status: a.hasMainLandmark && a.skippedHeadings.length === 0 ? 'pass' : 'warn',
      score: (a.hasMainLandmark ? 55 : 15) + (a.skippedHeadings.length === 0 ? 45 : 15),
      weight: 2,
      summary: `${a.hasMainLandmark ? '<main> present' : 'Missing <main>'} · ${a.skippedHeadings.length} skipped heading jumps`,
      selectors: a.skippedHeadings.slice(0, 6),
    });

    checks.push({
      id: 'a11y-dup-ids',
      category: 'accessibility',
      title: 'Unique Element IDs',
      status: a.duplicateIds.length === 0 ? 'pass' : 'warn',
      score: a.duplicateIds.length === 0 ? 100 : 50,
      weight: 1,
      summary:
        a.duplicateIds.length === 0
          ? 'No duplicate IDs detected'
          : `${a.duplicateIds.length} duplicate IDs: ${a.duplicateIds.slice(0, 4).join(', ')}`,
    });
  }

  // --- BEST PRACTICES ---
  {
    checks.push({
      id: 'bp-https',
      category: 'best-practices',
      title: 'Uses HTTPS',
      status: b.isHttps ? 'pass' : 'fail',
      score: b.isHttps ? 100 : 0,
      weight: 3,
      summary: b.isHttps ? 'Page served over secure HTTPS' : 'Insecure HTTP origin',
    });

    checks.push({
      id: 'bp-mixed-content',
      category: 'best-practices',
      title: 'No Mixed Content Resources',
      status: b.mixedContentUrls.length === 0 ? 'pass' : 'fail',
      score: b.mixedContentUrls.length === 0 ? 100 : 20,
      weight: 2,
      summary:
        b.mixedContentUrls.length === 0
          ? 'No insecure subresources found'
          : `${b.mixedContentUrls.length} HTTP resources on HTTPS page`,
    });

    checks.push({
      id: 'bp-blank-noopener',
      category: 'best-practices',
      title: 'Safe External Links (rel="noopener")',
      status: b.unsafeBlankLinks.length === 0 ? 'pass' : 'warn',
      score: b.unsafeBlankLinks.length === 0 ? 100 : 60,
      weight: 2,
      summary:
        b.unsafeBlankLinks.length === 0
          ? 'All target="_blank" links protected'
          : `${b.unsafeBlankLinks.length} target="_blank" links missing rel="noopener"`,
      selectors: b.unsafeBlankLinks.slice(0, 8),
    });

    checks.push({
      id: 'bp-broken-images',
      category: 'best-practices',
      title: 'No Broken Images',
      status: b.brokenImages.length === 0 ? 'pass' : 'fail',
      score: b.brokenImages.length === 0 ? 100 : 25,
      weight: 2,
      summary: b.brokenImages.length === 0 ? 'All loaded images valid' : `${b.brokenImages.length} broken images`,
      selectors: b.brokenImages.slice(0, 8),
    });

    checks.push({
      id: 'bp-doctype-deprecated',
      category: 'best-practices',
      title: 'HTML5 Doctype & Modern Markup',
      status: b.hasDoctype && b.deprecatedTags.length === 0 ? 'pass' : 'warn',
      score: (b.hasDoctype ? 60 : 10) + (b.deprecatedTags.length === 0 ? 40 : 10),
      weight: 2,
      summary: `${b.hasDoctype ? 'Valid doctype' : 'Missing <!DOCTYPE html>'} · ${b.deprecatedTags.length} deprecated tags`,
    });

    checks.push({
      id: 'bp-csp-scripts',
      category: 'best-practices',
      title: 'Script Hygiene',
      status: b.thirdPartyScripts <= 8 ? 'pass' : b.thirdPartyScripts <= 18 ? 'warn' : 'fail',
      score: b.thirdPartyScripts <= 8 ? 100 : b.thirdPartyScripts <= 18 ? 70 : 40,
      weight: 1,
      summary: `${b.thirdPartyScripts} third-party scripts · ${b.inlineScripts} inline scripts`,
      detail: b.hasCspMeta ? 'Meta Content-Security-Policy present.' : 'No meta CSP tag (check HTTP response headers).',
    });
  }

  // --- SEO ---
  {
    const titleGood = s.titleLength >= 10 && s.titleLength <= 65;
    checks.push({
      id: 'seo-title',
      category: 'seo',
      title: 'Document <title> Length',
      status: s.titleLength === 0 ? 'fail' : titleGood ? 'pass' : 'warn',
      score: s.titleLength === 0 ? 0 : titleGood ? 100 : 65,
      weight: 3,
      summary: s.titleLength === 0 ? 'Missing <title>' : `${s.titleLength} characters (ideal 10–65)`,
    });

    const descLen = s.metaDescription.trim().length;
    const descGood = descLen >= 50 && descLen <= 165;
    checks.push({
      id: 'seo-meta-desc',
      category: 'seo',
      title: 'Meta Description',
      status: descLen === 0 ? 'fail' : descGood ? 'pass' : 'warn',
      score: descLen === 0 ? 0 : descGood ? 100 : 70,
      weight: 3,
      summary: descLen === 0 ? 'Missing meta description' : `${descLen} characters (ideal 50–160)`,
    });

    checks.push({
      id: 'seo-viewport',
      category: 'seo',
      title: 'Mobile Viewport Meta',
      status: s.hasViewport ? 'pass' : 'fail',
      score: s.hasViewport ? 100 : 0,
      weight: 2,
      summary: s.hasViewport ? 'Viewport meta configured' : 'Missing <meta name="viewport">',
    });

    checks.push({
      id: 'seo-h1-canonical',
      category: 'seo',
      title: 'H1 Heading & Canonical URL',
      status: s.h1Count === 1 && Boolean(s.canonicalHref) ? 'pass' : 'warn',
      score: (s.h1Count === 1 ? 55 : s.h1Count > 1 ? 35 : 15) + (s.canonicalHref ? 45 : 15),
      weight: 2,
      summary: `${s.h1Count} <h1> tag(s) · ${s.canonicalHref ? 'Canonical set' : 'No canonical link'}`,
    });

    const blocked = /noindex/i.test(s.robotsContent);
    checks.push({
      id: 'seo-crawlable',
      category: 'seo',
      title: 'Indexability (robots meta)',
      status: blocked ? 'warn' : 'pass',
      score: blocked ? 40 : 100,
      weight: 2,
      summary: blocked ? `Blocked by robots: "${s.robotsContent}"` : 'Page is indexable',
    });

    const socialCount = [s.hasOgTitle, s.hasOgDescription, s.hasOgImage, s.hasTwitterCard].filter(Boolean).length;
    checks.push({
      id: 'seo-social-structured',
      category: 'seo',
      title: 'Open Graph, Twitter & Structured Data',
      status: socialCount >= 3 && s.invalidJsonLdCount === 0 ? 'pass' : 'warn',
      score: clampScore(socialCount * 25 - s.invalidJsonLdCount * 30),
      weight: 2,
      summary: `${socialCount}/4 social tags · ${s.jsonLdCount} JSON-LD block(s)`,
      detail:
        s.vagueLinks.length > 0
          ? `${s.vagueLinks.length} links use generic text (e.g. "click here").`
          : undefined,
      selectors: s.vagueLinks.slice(0, 6),
    });
  }

  // Weighted category averages
  const categories: AuditCategoryId[] = ['performance', 'accessibility', 'best-practices', 'seo'];
  const scores = {} as Record<AuditCategoryId, number>;

  for (const cat of categories) {
    const items = checks.filter((c) => c.category === cat);
    const totalW = items.reduce((acc, c) => acc + c.weight, 0) || 1;
    const weighted = items.reduce((acc, c) => acc + c.score * c.weight, 0);
    scores[cat] = clampScore(weighted / totalW);
  }

  return {
    url: snapshot.url,
    title: snapshot.title,
    collectedAt: snapshot.collectedAt,
    scores,
    vitals: {
      ttfbMs: p.ttfbMs,
      fcpMs: p.fcpMs,
      lcpMs: p.lcpMs,
      cls: p.cls,
      loadMs: p.loadMs,
      domNodes: p.domNodes,
      totalTransferBytes: p.totalTransferBytes,
    },
    checks,
  };
}

export function formatAuditMarkdown(report: AuditReport): string {
  const lines: string[] = [
    `# DevSide Page Audit Report`,
    ``,
    `- **URL:** ${report.url}`,
    `- **Title:** ${report.title || '(untitled)'}`,
    `- **Date:** ${new Date(report.collectedAt).toISOString()}`,
    ``,
    `## Scores`,
    `| Category | Score |`,
    `|---|---|`,
    `| Performance | ${report.scores.performance}/100 |`,
    `| Accessibility | ${report.scores.accessibility}/100 |`,
    `| Best Practices | ${report.scores['best-practices']}/100 |`,
    `| SEO | ${report.scores.seo}/100 |`,
    ``,
    `## Findings`,
  ];

  for (const check of report.checks) {
    const badge = check.status === 'pass' ? '[PASS]' : check.status === 'warn' ? '[WARN]' : '[FAIL]';
    lines.push(`- ${badge} **${check.title}** (${check.category}): ${check.summary}`);
  }
  return lines.join('\n');
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatAuditHtml(report: AuditReport): string {
  const rows = report.checks
    .map(
      (c) =>
        `<tr><td>${escapeHtml(c.category)}</td><td><strong>${escapeHtml(c.title)}</strong></td><td>${c.status.toUpperCase()} (${c.score})</td><td>${escapeHtml(c.summary)}</td></tr>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>DevSide Audit — ${escapeHtml(report.title || report.url)}</title>
<style>
  body { font-family: system-ui, sans-serif; background: #0f172a; color: #e2e8f0; padding: 24px; max-width: 960px; margin: 0 auto; }
  .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 16px 0 24px; }
  .card { background: #1e293b; border-radius: 10px; padding: 14px; text-align: center; }
  .score { font-size: 28px; font-weight: 700; color: #38bdf8; }
  table { width: 100%; border-collapse: collapse; background: #1e293b; border-radius: 10px; overflow: hidden; }
  th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid #334155; font-size: 13px; }
  th { background: #020617; }
</style>
</head>
<body>
  <h1>DevSide Page Audit Report</h1>
  <p><strong>URL:</strong> ${escapeHtml(report.url)}<br /><strong>Generated:</strong> ${escapeHtml(new Date(report.collectedAt).toLocaleString())}</p>
  <div class="grid">
    <div class="card"><div class="score">${report.scores.performance}</div><div>Performance</div></div>
    <div class="card"><div class="score">${report.scores.accessibility}</div><div>Accessibility</div></div>
    <div class="card"><div class="score">${report.scores['best-practices']}</div><div>Best Practices</div></div>
    <div class="card"><div class="score">${report.scores.seo}</div><div>SEO</div></div>
  </div>
  <table>
    <thead><tr><th>Category</th><th>Audit</th><th>Status</th><th>Summary</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}
