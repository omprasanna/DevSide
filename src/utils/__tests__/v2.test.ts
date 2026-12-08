import { describe, it, expect } from 'vitest';
import {
  computeFullPageSlices,
  computeRegionSlices,
  computeContainerRegionSlices,
  isTopHeaderBand,
  rectsOverlapBy,
  buildOverlaySamplePoints,
  clampCropRect,
  formatBytes,
  applySelectionDrag,
  dataUrlToBlobBytes,
} from '../screenshot';
import { scorePageAudit, formatAuditMarkdown, formatAuditHtml, largestClsSessionWindow, type PageAuditSnapshot } from '../audit';
import { parseCurlCommand, toCurlCommand, toFetchSnippet } from '../curl';
import {
  prepareFetchRequest,
  createDefaultApiRequest,
  sanitizeApiRequest,
  formFieldsFromBody,
} from '../apiTester';
import { decodeJwt } from '../jwt';
import {
  parseDocumentCookies,
  buildCookieAssignment,
  buildCookieDeletion,
  cookiePathCandidates,
  cookieDomainCandidates,
} from '../storageInspector';
import { resolveSocialCard, generateMetaHtmlSnippet, EMPTY_META } from '../metaPreview';
import { parseMarkdownBlocks, sanitizeLinkHref } from '../markdown';
import { detectToolForText } from '../detect';

describe('Screenshot math utilities', () => {
  it('computes non-overlapping full-page slices with exact bottom overlap crop', () => {
    const plan = computeFullPageSlices(2300, 1000);
    expect(plan.truncated).toBe(false);
    expect(plan.slices).toEqual([
      { scrollY: 0, destY: 0, sourceY: 0, sliceHeight: 1000 },
      { scrollY: 1000, destY: 1000, sourceY: 0, sliceHeight: 1000 },
      { scrollY: 1300, destY: 2000, sourceY: 700, sliceHeight: 300 },
    ]);

    const capped = computeFullPageSlices(50_000, 1000, 16_000);
    expect(capped.truncated).toBe(true);
    expect(capped.totalHeight).toBe(16_000);
  });

  it('clamps DPR-scaled crop rects safely within image bounds', () => {
    const rect = clampCropRect(
      { x: 100, y: 50, width: 300, height: 200 },
      { width: 1000, height: 800 },
      { width: 2000, height: 1600 },
    );
    expect(rect).toEqual({ x: 200, y: 100, width: 600, height: 400 });
    expect(formatBytes(1536)).toBe('1.5 KB');
  });

  it('moves and resizes selection rects within viewport bounds and minimum size', () => {
    const origin = { x: 100, y: 100, width: 200, height: 150 };
    const bounds = { width: 800, height: 600 };

    expect(applySelectionDrag(origin, 'move', -200, 500, bounds)).toEqual({
      x: 0,
      y: 450,
      width: 200,
      height: 150,
    });
    expect(applySelectionDrag(origin, 'nw', -30, 20, bounds)).toEqual({
      x: 70,
      y: 120,
      width: 230,
      height: 130,
    });
    expect(applySelectionDrag(origin, 'se', 50, -200, bounds)).toEqual({
      x: 100,
      y: 100,
      width: 250,
      height: 8,
    });
    expect(applySelectionDrag(origin, 'n', 0, 200, bounds)).toEqual({
      x: 100,
      y: 242,
      width: 200,
      height: 8,
    });
    expect(applySelectionDrag(origin, 'e', 700, 0, bounds)).toEqual({
      x: 100,
      y: 100,
      width: 700,
      height: 150,
    });
    expect(applySelectionDrag(origin, 'w', 300, 0, bounds)).toEqual({
      x: 292,
      y: 100,
      width: 8,
      height: 150,
    });
    expect(applySelectionDrag(origin, 's', 0, 500, bounds)).toEqual({
      x: 100,
      y: 100,
      width: 200,
      height: 500,
    });
    expect(applySelectionDrag(origin, 'ne', 20, -40, bounds)).toEqual({
      x: 100,
      y: 60,
      width: 220,
      height: 190,
    });
    expect(applySelectionDrag(origin, 'sw', -20, 40, bounds)).toEqual({
      x: 80,
      y: 100,
      width: 220,
      height: 190,
    });
  });

  it('decodes base64 image data URLs into bytes and rejects invalid ones', () => {
    const decoded = dataUrlToBlobBytes('data:image/png;base64,SGVsbG8=');
    expect(decoded.mime).toBe('image/png');
    expect(Array.from(decoded.bytes)).toEqual([72, 101, 108, 108, 111]);
    expect(() => dataUrlToBlobBytes('https://example.com/a.png')).toThrow();
    expect(() => dataUrlToBlobBytes('data:text/plain,hello')).toThrow();
  });

  it('computes single and multi-viewport region slices cleanly', () => {
    const mid = computeRegionSlices(400, 300, 800, 3000);
    expect(mid).toEqual({
      truncated: false,
      totalHeight: 300,
      slices: [{ scrollY: 400, destY: 0, sourceY: 0, sliceHeight: 300 }],
    });

    const bottom = computeRegionSlices(2500, 400, 800, 3000);
    expect(bottom).toEqual({
      truncated: false,
      totalHeight: 400,
      slices: [{ scrollY: 2200, destY: 0, sourceY: 300, sliceHeight: 400 }],
    });

    const multi = computeRegionSlices(500, 2200, 800, 3000);
    expect(multi.truncated).toBe(false);
    expect(multi.totalHeight).toBe(2200);
    expect(multi.slices).toEqual([
      { scrollY: 500, destY: 0, sourceY: 0, sliceHeight: 800 },
      { scrollY: 1300, destY: 800, sourceY: 0, sliceHeight: 800 },
      { scrollY: 2100, destY: 1600, sourceY: 0, sliceHeight: 600 },
    ]);

    const capped = computeRegionSlices(100, 5000, 800, 6000, 1500);
    expect(capped.truncated).toBe(true);
    expect(capped.totalHeight).toBe(1500);
    expect(capped.slices.reduce((sum, s) => sum + s.sliceHeight, 0)).toBe(1500);
  });

  it('computes container region slices for root window and inner SPA scrollers', () => {
    // 1. Root window equivalent
    const rootPlan = computeContainerRegionSlices({
      regionY: 500,
      regionHeight: 2200,
      viewportHeight: 800,
      portTop: 0,
      portBottom: 800,
      maxScrollY: 2200,
    });
    expect(rootPlan).toEqual(computeRegionSlices(500, 2200, 800, 3000));

    // 2. SPA inner scroll container mid-scroll manual selection
    const spaRegion = computeContainerRegionSlices({
      regionY: 500,
      regionHeight: 1600,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    expect(spaRegion.truncated).toBe(false);
    expect(spaRegion.totalHeight).toBe(1600);
    expect(spaRegion.slices).toEqual([
      { scrollY: 436, destY: 0, sourceY: 64, sliceHeight: 700 },
      { scrollY: 1136, destY: 700, sourceY: 64, sliceHeight: 700 },
      { scrollY: 1836, destY: 1400, sourceY: 64, sliceHeight: 200 },
    ]);

    // 3. SPA full-page capture from top header to bottom footer
    const spaFull = computeContainerRegionSlices({
      regionY: 0,
      regionHeight: 3880,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    expect(spaFull.truncated).toBe(false);
    expect(spaFull.totalHeight).toBe(3880);
    expect(spaFull.slices[0]).toEqual({ scrollY: 0, destY: 0, sourceY: 0, sliceHeight: 764 });
    expect(spaFull.slices[1]).toEqual({ scrollY: 700, destY: 764, sourceY: 64, sliceHeight: 700 });
    expect(spaFull.slices[spaFull.slices.length - 1]).toEqual({
      scrollY: 3000,
      destY: 3564,
      sourceY: 564,
      sliceHeight: 316,
    });
    expect(spaFull.slices.reduce((sum, s) => sum + s.sliceHeight, 0)).toBe(3880);

    // 4. Non-scrolling container and maxHeight truncation
    const noScroll = computeContainerRegionSlices({
      regionY: 100,
      regionHeight: 400,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 0,
    });
    expect(noScroll.slices).toEqual([{ scrollY: 0, destY: 0, sourceY: 100, sliceHeight: 400 }]);

    const capped = computeContainerRegionSlices({
      regionY: 64,
      regionHeight: 4000,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 5000,
      maxHeight: 1500,
    });
    expect(capped.truncated).toBe(true);
    expect(capped.totalHeight).toBe(1500);
    expect(capped.slices.reduce((sum, s) => sum + s.sliceHeight, 0)).toBe(1500);
  });

  it('supports content-relative container slices for inner-scroller captures', () => {
    // Content coordinate 0 maps to the container's viewport top (portTop = 64).
    const contentFull = computeContainerRegionSlices({
      regionY: 0,
      regionHeight: 3700,
      contentRelative: true,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    const anchoredFull = computeContainerRegionSlices({
      regionY: 64,
      regionHeight: 3700,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    expect(contentFull).toEqual(anchoredFull);
    expect(contentFull.slices[0]).toEqual({ scrollY: 0, destY: 0, sourceY: 64, sliceHeight: 700 });
    expect(contentFull.slices.reduce((sum, s) => sum + s.sliceHeight, 0)).toBe(3700);

    // A content-relative region start (500) is equivalent to the page-anchored
    // start (500 + portTop) used by the viewport-coordinate API.
    const contentRegion = computeContainerRegionSlices({
      regionY: 500,
      regionHeight: 1600,
      contentRelative: true,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    const anchoredRegion = computeContainerRegionSlices({
      regionY: 564,
      regionHeight: 1600,
      viewportHeight: 880,
      portTop: 64,
      portBottom: 764,
      maxScrollY: 3000,
    });
    expect(contentRegion).toEqual(anchoredRegion);
  });

  it('classifies top header bands, box overlaps, and overlay sample points', () => {
    expect(isTopHeaderBand({ top: 0, bottom: 64 }, 0, 880)).toBe(true);
    expect(isTopHeaderBand({ top: 720, bottom: 860 }, 0, 880)).toBe(false);
    expect(isTopHeaderBand({ top: 10, bottom: 400 }, 0, 880)).toBe(false);

    const port = { left: 260, top: 64, right: 1280, bottom: 880 };
    expect(rectsOverlapBy({ left: 300, top: 740, right: 1000, bottom: 870 }, port)).toBe(true);
    expect(rectsOverlapBy({ left: 0, top: 0, right: 250, bottom: 880 }, port)).toBe(false);
    expect(rectsOverlapBy({ left: 260, top: 0, right: 400, bottom: 68 }, port, 16, 12)).toBe(false);

    const pts = buildOverlaySamplePoints(260, 64, 1280, 880);
    expect(pts.length).toBeGreaterThanOrEqual(70);
    for (const p of pts) {
      expect(p.x).toBeGreaterThanOrEqual(262);
      expect(p.x).toBeLessThanOrEqual(1278);
      expect(p.y).toBeGreaterThanOrEqual(66);
      expect(p.y).toBeLessThanOrEqual(878);
    }
    expect(buildOverlaySamplePoints(100, 100, 102, 200)).toEqual([]);
  });
});

describe('Lighthouse Audit scoring engine', () => {
  const healthySnapshot: PageAuditSnapshot = {
    url: 'https://devside.example.com/',
    title: 'DevSide — Developer Toolkit',
    collectedAt: 1765000000000,
    performance: {
      ttfbMs: 180,
      fcpMs: 650,
      lcpMs: 1200,
      cls: 0.02,
      domContentLoadedMs: 400,
      loadMs: 900,
      domNodes: 320,
      maxDomDepth: 11,
      renderBlockingScripts: 0,
      renderBlockingStylesheets: 1,
      totalRequests: 14,
      totalTransferBytes: 240_000,
      oversizedImages: [],
      unsizedImages: [],
      unlazyImages: 0,
    },
    accessibility: {
      htmlLang: 'en',
      missingAltImages: [],
      unlabeledInputs: [],
      emptyButtons: [],
      emptyLinks: [],
      skippedHeadings: [],
      duplicateIds: [],
      hasMainLandmark: true,
      smallTapTargets: [],
      contrastSamples: [
        {
          selector: 'body > p',
          text: 'Hello',
          color: 'rgb(15, 23, 42)',
          backgroundColor: 'rgb(255, 255, 255)',
          fontSizePx: 16,
          fontWeight: 400,
        },
      ],
    },
    bestPractices: {
      isHttps: true,
      hasDoctype: true,
      mixedContentUrls: [],
      unsafeBlankLinks: [],
      brokenImages: [],
      deprecatedTags: [],
      inlineScripts: 0,
      hasCspMeta: true,
      thirdPartyScripts: 1,
    },
    seo: {
      titleLength: 27,
      metaDescription: 'A fast cross-browser developer toolkit with offline JSON, JWT, regex, screenshot and audit tools.',
      hasViewport: true,
      canonicalHref: 'https://devside.example.com/',
      h1Count: 1,
      robotsContent: 'index, follow',
      vagueLinks: [],
      hasOgTitle: true,
      hasOgDescription: true,
      hasOgImage: true,
      hasTwitterCard: true,
      jsonLdCount: 1,
      invalidJsonLdCount: 0,
    },
  };

  it('scores healthy pages near 100 and exports Markdown & HTML reports', () => {
    const report = scorePageAudit(healthySnapshot);
    expect(report.scores.performance).toBe(100);
    expect(report.scores.accessibility).toBe(100);
    expect(report.scores['best-practices']).toBe(100);
    expect(report.scores.seo).toBe(100);

    const md = formatAuditMarkdown(report);
    expect(md).toContain('# DevSide Page Audit Report');
    expect(md).toContain('100/100');

    const html = formatAuditHtml(report);
    expect(html).toContain('<!doctype html>');
    expect(html).toContain('DevSide — Developer Toolkit');
  });

  it('penalizes low WCAG contrast, missing alt text, HTTP origin, and missing SEO metadata', () => {
    const bad: PageAuditSnapshot = {
      ...healthySnapshot,
      accessibility: {
        ...healthySnapshot.accessibility,
        htmlLang: '',
        missingAltImages: ['img.hero'],
        contrastSamples: [
          {
            selector: 'p.muted',
            text: 'Hard to read',
            color: 'rgb(200, 200, 200)',
            backgroundColor: 'rgb(255, 255, 255)',
            fontSizePx: 14,
            fontWeight: 400,
          },
        ],
      },
      bestPractices: {
        ...healthySnapshot.bestPractices,
        isHttps: false,
      },
      seo: {
        ...healthySnapshot.seo,
        titleLength: 0,
        metaDescription: '',
        hasViewport: false,
      },
    };
    const report = scorePageAudit(bad);
    expect(report.scores.accessibility).toBeLessThan(75);
    expect(report.scores['best-practices']).toBeLessThan(80);
    expect(report.scores.seo).toBeLessThan(50);
  });

  it('clamps the social/structured-data check score to 0–100', () => {
    const report = scorePageAudit({
      ...healthySnapshot,
      seo: {
        ...healthySnapshot.seo,
        hasOgTitle: false,
        hasOgDescription: false,
        hasOgImage: false,
        hasTwitterCard: false,
        invalidJsonLdCount: 10,
      },
    });
    const check = report.checks.find((c) => c.id === 'seo-social-structured');
    expect(check?.score).toBe(0);
  });

  it('uses the largest CLS session window rather than summing every shift', () => {
    // Shifts 0-900ms form one window; a >1s gap starts a new window.
    expect(
      largestClsSessionWindow([
        { startTime: 100, value: 0.1 },
        { startTime: 600, value: 0.2 },
        { startTime: 1800, value: 0.05 },
      ]),
    ).toBeCloseTo(0.3);
    expect(
      largestClsSessionWindow([
        { startTime: 0, value: 0.1 },
        { startTime: 500, value: 0.1 },
        { startTime: 1600, value: 0.4 },
      ]),
    ).toBeCloseTo(0.4);
    // Continuous shifts spanning >=5s cannot all share one window.
    const continuous = Array.from({ length: 7 }, (_, i) => ({
      startTime: i * 900,
      value: 0.1,
    }));
    expect(largestClsSessionWindow(continuous)).toBeCloseTo(0.6);
    expect(largestClsSessionWindow([])).toBe(0);
  });
});

describe('API Tester & cURL utilities', () => {
  it('parses multiline cURL commands with headers, method, and JSON body', () => {
    const cmd = `curl -X POST 'https://api.example.com/v1/items' \\
      -H 'Authorization: Bearer tok_123' \\
      -H "Content-Type: application/json" \\
      --data-raw '{"name":"DevSide"}'`;
    const parsed = parseCurlCommand(cmd);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.request.method).toBe('POST');
      expect(parsed.request.url).toBe('https://api.example.com/v1/items');
      expect(parsed.request.headers).toHaveLength(2);
      expect(parsed.request.bodyType).toBe('json');
      expect(parsed.request.body).toBe('{"name":"DevSide"}');
    }
    expect(detectToolForText(cmd).tool).toBe('api');
  });

  it('ignores value-taking flags and supports --flag=value forms when finding the URL', () => {
    const spaced = parseCurlCommand(
      "curl --max-time 10 --connect-timeout 5 --url 'https://api.example.com/v2/items'",
    );
    expect(spaced.ok).toBe(true);
    if (spaced.ok) {
      expect(spaced.request.url).toBe('https://api.example.com/v2/items');
      expect(spaced.request.method).toBe('GET');
    }

    const inline = parseCurlCommand(
      "curl --url=https://api.example.com/v3/items --data-raw '{\"a\":1}'",
    );
    expect(inline.ok).toBe(true);
    if (inline.ok) {
      expect(inline.request.url).toBe('https://api.example.com/v3/items');
      expect(inline.request.method).toBe('POST');
      expect(inline.request.body).toBe('{"a":1}');
    }
  });

  it('parses attached short options for method, headers, and body', () => {
    const parsed = parseCurlCommand(
      "curl -XPUT -H'Content-Type: application/json' -H'X-Trace: abc' -d'{\"ok\":true}' 'https://api.example.com/items'",
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.request.method).toBe('PUT');
      expect(parsed.request.url).toBe('https://api.example.com/items');
      expect(parsed.request.headers.map((h) => [h.key, h.value])).toEqual([
        ['Content-Type', 'application/json'],
        ['X-Trace', 'abc'],
      ]);
      expect(parsed.request.body).toBe('{"ok":true}');
      expect(parsed.request.bodyType).toBe('json');
    }
  });

  it('preserves cURL form defaults and --data-urlencode semantics', () => {
    const form = parseCurlCommand("curl -d 'a=1&b=2' 'https://api.example.com/form'");
    expect(form.ok).toBe(true);
    if (form.ok) {
      expect(form.request.bodyType).toBe('form');
      expect(form.request.body).toBe('a=1&b=2');
    }

    const jsonWithoutHeader = parseCurlCommand(
      "curl -d '{\"a\":1}' 'https://api.example.com/json'",
    );
    expect(jsonWithoutHeader.ok).toBe(true);
    if (jsonWithoutHeader.ok) {
      expect(jsonWithoutHeader.request.bodyType).toBe('form');
      expect(jsonWithoutHeader.request.body).toBe('{"a":1}');
    }

    const urlencoded = parseCurlCommand(
      "curl --data-urlencode 'q=hello world&x' --data-urlencode 'flag=a+b' 'https://api.example.com/search'",
    );
    expect(urlencoded.ok).toBe(true);
    if (urlencoded.ok) {
      expect(urlencoded.request.bodyType).toBe('form');
      expect(urlencoded.request.body).toBe('q=hello%20world%26x&flag=a%2Bb');
    }

    const getWithEncoding = parseCurlCommand(
      "curl -G --data-urlencode 'q=hello world' 'https://api.example.com/find'",
    );
    expect(getWithEncoding.ok).toBe(true);
    if (getWithEncoding.ok) {
      expect(getWithEncoding.request.url).toBe('https://api.example.com/find?q=hello%20world');
    }

    const explicitPlain = parseCurlCommand(
      "curl -H 'Content-Type: text/plain' -d 'hello' 'https://api.example.com/echo'",
    );
    expect(explicitPlain.ok).toBe(true);
    if (explicitPlain.ok) {
      expect(explicitPlain.request.bodyType).toBe('raw');
    }
  });

  it('maps cURL HEAD aliases to the HEAD method', () => {
    for (const cmd of [
      "curl -I 'https://api.example.com/head'",
      "curl --head 'https://api.example.com/head'",
      "curl -sI 'https://api.example.com/head'",
    ]) {
      const parsed = parseCurlCommand(cmd);
      expect(parsed.ok).toBe(true);
      if (parsed.ok) expect(parsed.request.method).toBe('HEAD');
    }
  });

  it('infers POST from empty data options', () => {
    const empty = parseCurlCommand("curl -d '' 'https://api.example.com/empty'");
    expect(empty.ok).toBe(true);
    if (empty.ok) {
      expect(empty.request.method).toBe('POST');
      expect(empty.request.body).toBe('');
      expect(empty.request.bodyType).toBe('form');
    }

    const rawEmpty = parseCurlCommand("curl --data-raw '' 'https://api.example.com/empty'");
    expect(rawEmpty.ok).toBe(true);
    if (rawEmpty.ok) expect(rawEmpty.request.method).toBe('POST');

    const getEmpty = parseCurlCommand("curl -G -d '' 'https://api.example.com/empty'");
    expect(getEmpty.ok).toBe(true);
    if (getEmpty.ok) {
      expect(getEmpty.request.method).toBe('GET');
      expect(getEmpty.request.bodyType).toBe('none');
    }
  });

  it('moves cURL -G/--get data options into the URL query', () => {
    const short = parseCurlCommand(
      "curl -G -d 'a=1' -d 'b=two' 'https://api.example.com/search?q=x'",
    );
    expect(short.ok).toBe(true);
    if (short.ok) {
      expect(short.request.method).toBe('GET');
      expect(short.request.url).toBe('https://api.example.com/search?q=x&a=1&b=two');
      expect(short.request.body).toBe('');
      expect(short.request.bodyType).toBe('none');
    }

    const long = parseCurlCommand(
      "curl --get --data-raw 'q=hello' 'https://api.example.com/find'",
    );
    expect(long.ok).toBe(true);
    if (long.ok) {
      expect(long.request.method).toBe('GET');
      expect(long.request.url).toBe('https://api.example.com/find?q=hello');
    }

    const explicitMethod = parseCurlCommand(
      "curl -X POST -G -d 'a=1' 'https://api.example.com/search'",
    );
    expect(explicitMethod.ok).toBe(true);
    if (explicitMethod.ok) {
      expect(explicitMethod.request.method).toBe('POST');
      expect(explicitMethod.request.url).toBe('https://api.example.com/search?a=1');
      expect(explicitMethod.request.body).toBe('');
    }
  });

  it('appends --url-query data and rejects file uploads', () => {
    const parsed = parseCurlCommand(
      "curl --url-query 'q=hello world' --url-query '+raw=a&b' 'https://api.example.com/find?x=1#frag'",
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.request.method).toBe('GET');
      expect(parsed.request.url).toBe(
        'https://api.example.com/find?x=1&q=hello%20world&raw=a&b#frag',
      );
      expect(parsed.request.bodyType).toBe('none');
    }

    for (const cmd of [
      "curl -T 'a.txt' 'https://api.example.com/upload'",
      "curl -Ta.txt 'https://api.example.com/upload'",
      "curl --upload-file=a.txt 'https://api.example.com/upload'",
    ]) {
      const upload = parseCurlCommand(cmd);
      expect(upload.ok).toBe(false);
      if (!upload.ok) expect(upload.error).toMatch(/upload/i);
    }
  });

  it('rejects multipart forms including attached short and long syntax', () => {
    const commands = [
      "curl -F 'file=@a.txt' 'https://api.example.com/upload'",
      "curl -Ffile=@a.txt 'https://api.example.com/upload'",
      "curl --form=file=@a.txt 'https://api.example.com/upload'",
      "curl --form-string=file=@a.txt 'https://api.example.com/upload'",
    ];
    for (const cmd of commands) {
      const parsed = parseCurlCommand(cmd);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.error).toMatch(/Multipart form data/);
    }
  });

  it('splits imported form bodies into form fields', () => {
    expect(formFieldsFromBody('a=1&b=hello+world&c=%26')).toEqual([
      { id: 'form-0', key: 'a', value: '1', enabled: true },
      { id: 'form-1', key: 'b', value: 'hello world', enabled: true },
      { id: 'form-2', key: 'c', value: '&', enabled: true },
    ]);
    expect(formFieldsFromBody('{"a":1}')).toEqual([]);
    expect(formFieldsFromBody('plain text')).toEqual([]);
    expect(formFieldsFromBody('a=1&flag')).toEqual([]);

    const parsedForm = parseCurlCommand(
      "curl -X POST 'https://api.example.com/form' -H 'Content-Type: application/x-www-form-urlencoded' --data-raw 'a=1&b=2'",
    );
    expect(parsedForm.ok).toBe(true);
    if (parsedForm.ok) {
      expect(parsedForm.request.bodyType).toBe('form');
      expect(formFieldsFromBody(parsedForm.request.body)).toHaveLength(2);
    }
  });

  it('serializes imported form fields into the outgoing request body', () => {
    const req = createDefaultApiRequest();
    req.method = 'POST';
    req.url = 'https://api.example.com/form';
    req.bodyType = 'form';
    req.body = 'a=1&b=2';
    req.formFields = formFieldsFromBody(req.body);
    const prep = prepareFetchRequest(req);
    expect(prep.ok).toBe(true);
    if (prep.ok) {
      expect(prep.prepared.body).toBe('a=1&b=2');
      expect(prep.prepared.headers['Content-Type']).toBe(
        'application/x-www-form-urlencoded',
      );
    }
  });

  it('does not resend removed or disabled form fields from the fallback body', () => {
    const req = createDefaultApiRequest();
    req.method = 'POST';
    req.url = 'https://api.example.com/form';
    req.bodyType = 'form';
    req.body = 'a=1&b=2';
    req.formFields = [];

    const removed = prepareFetchRequest(req);
    expect(removed.ok).toBe(true);
    if (removed.ok) expect(removed.prepared.body).toBe('');

    req.formFields = [
      { id: 'f1', key: 'a', value: '1', enabled: false },
      { id: 'f2', key: 'b', value: '2', enabled: false },
    ];
    const disabled = prepareFetchRequest(req);
    expect(disabled.ok).toBe(true);
    if (disabled.ok) expect(disabled.prepared.body).toBe('');

    // Non-form bodies imported with cURL's default form content type still use
    // the raw fallback because there are no rows to lose.
    req.body = '{"a":1}';
    req.formFields = [];
    const rawFallback = prepareFetchRequest(req);
    expect(rawFallback.ok).toBe(true);
    if (rawFallback.ok) expect(rawFallback.prepared.body).toBe('{"a":1}');
  });

  it('rejects imported GET/HEAD requests that carry a body', () => {
    const parsed = parseCurlCommand(
      "curl -X GET -d 'a=1' 'https://api.example.com/get'",
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const req = {
      ...createDefaultApiRequest(),
      method: parsed.request.method,
      url: parsed.request.url,
      headers: parsed.request.headers,
      bodyType: parsed.request.bodyType,
      body: parsed.request.body,
      formFields: formFieldsFromBody(parsed.request.body),
    };
    const prep = prepareFetchRequest(req);
    expect(prep.ok).toBe(false);
    if (!prep.ok) expect(prep.error).toMatch(/GET requests cannot include a request body/);

    const headPrep = prepareFetchRequest({ ...req, method: 'HEAD' });
    expect(headPrep.ok).toBe(false);
    if (!headPrep.ok) expect(headPrep.error).toMatch(/HEAD requests cannot include a request body/);
  });

  it('sanitizes untrusted imported collection entries', () => {
    const clean = sanitizeApiRequest({
      method: 'post',
      url: 'https://api.example.com',
      params: [{ key: 'a', value: '1', enabled: false }],
      auth: { type: 'bearer', bearerToken: 'tok' },
      bodyType: 'json',
      body: '{}',
    });
    expect(clean).not.toBeNull();
    expect(clean?.method).toBe('POST');
    expect(clean?.auth.type).toBe('bearer');
    expect(clean?.params).toHaveLength(1);
    expect(clean?.headers).toEqual([]);

    expect(sanitizeApiRequest(null)).toBeNull();
    expect(sanitizeApiRequest('nope')).toBeNull();
    expect(sanitizeApiRequest([1, 2, 3])).toBeNull();

    // Form collections that only carry an encoded body still produce editable
    // fields, otherwise the payload would be dropped when re-sent.
    const formImport = sanitizeApiRequest({
      method: 'POST',
      url: 'https://api.example.com/form',
      bodyType: 'form',
      body: 'a=1&b=two+words',
    });
    expect(formImport?.formFields).toEqual([
      { id: 'form-0', key: 'a', value: '1', enabled: true },
      { id: 'form-1', key: 'b', value: 'two words', enabled: true },
    ]);
  });

  it('prepares fetch requests with Bearer/API-key auth and generates cURL & fetch snippets', () => {
    const req = createDefaultApiRequest();
    req.method = 'POST';
    req.url = 'https://api.example.com/test';
    req.auth = { ...req.auth, type: 'bearer', bearerToken: 'my.jwt.token' };
    req.bodyType = 'json';
    req.body = '{"ok":true}';

    const prep = prepareFetchRequest(req);
    expect(prep.ok).toBe(true);
    if (prep.ok) {
      expect(prep.prepared.headers['Authorization']).toBe('Bearer my.jwt.token');
      expect(prep.prepared.headers['Content-Type']).toBe('application/json');
      expect(toCurlCommand(prep.prepared)).toContain("curl -X POST 'https://api.example.com/test'");
      expect(toFetchSnippet(prep.prepared)).toContain('await fetch(');
    }
  });
});

describe('JWT status precedence', () => {
  const toBase64Url = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

  it('reports expired when exp is past even if nbf is in the future', () => {
    const token = `${toBase64Url({ alg: 'none' })}.${toBase64Url({
      nbf: 1_800_000_000,
      exp: 1_600_000_000,
    })}.sig`;
    const result = decodeJwt(token, 1_700_000_000_000);
    expect(result.valid).toBe(true);
    expect(result.status).toBe('expired');
  });

  it('reports not-yet-valid for a future nbf that is before expiry', () => {
    const token = `${toBase64Url({ alg: 'none' })}.${toBase64Url({
      nbf: 1_700_000_100,
      exp: 1_700_000_200,
    })}.sig`;
    const result = decodeJwt(token, 1_700_000_000_000);
    expect(result.status).toBe('not-yet-valid');
  });
});

describe('Storage Inspector, Meta Preview & Safe Markdown utilities', () => {
  it('parses and formats document.cookie strings', () => {
    const entries = parseDocumentCookies('theme=dark; token=abc%20123; empty=');
    expect(entries.map((e) => [e.key, e.value])).toEqual([
      ['empty', ''],
      ['theme', 'dark'],
      ['token', 'abc 123'],
    ]);
    expect(buildCookieAssignment('a', '1 2')).toBe('a=1%202; path=/');
    expect(buildCookieAssignment('a', '1 2', '/app', '.example.com')).toBe(
      'a=1%202; path=/app; domain=.example.com',
    );
    expect(buildCookieDeletion('a')).toContain('1970');
    expect(buildCookieDeletion('a', '/app', '.example.com')).toContain('path=/app');
    expect(buildCookieDeletion('a', '/app', '.example.com')).toContain(
      'domain=.example.com',
    );
  });

  it('builds cookie path and domain deletion candidates', () => {
    expect(cookiePathCandidates('/a/b/c')).toEqual(['/', '/a/b/c', '/a/b/', '/a/b', '/a/', '/a']);
    expect(cookiePathCandidates('/')).toEqual(['/']);
    expect(cookieDomainCandidates('www.example.com')).toEqual([
      '',
      'www.example.com',
      'example.com',
    ]);
    expect(cookieDomainCandidates('localhost')).toEqual(['']);
    expect(cookieDomainCandidates('127.0.0.1')).toEqual(['']);
  });

  it('resolves social card fallbacks and generates meta HTML', () => {
    const resolved = resolveSocialCard(EMPTY_META);
    expect(resolved.socialTitle).toBe(EMPTY_META.title);
    expect(resolved.warnings.length).toBeGreaterThan(0);
    const snippet = generateMetaHtmlSnippet(EMPTY_META);
    expect(snippet).toContain('<meta property="og:title"');
  });

  it('parses Markdown blocks and blocks unsafe javascript: URLs', () => {
    const blocks = parseMarkdownBlocks('# Title\n\nHello **world** `code` [safe](https://a.com) [xss](javascript:alert(1))\n\n- item 1\n- item 2\n\n```ts\nconst x = 1;\n```');
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'paragraph', 'list', 'code']);
    expect(sanitizeLinkHref('javascript:alert(1)')).toBeNull();
    expect(sanitizeLinkHref('https://github.com/omprasanna/DevToolkit')).toBe(
      'https://github.com/omprasanna/DevToolkit',
    );
  });
});
