import { describe, it, expect } from 'vitest';
import { computeFullPageSlices, clampCropRect, formatBytes } from '../screenshot';
import { scorePageAudit, formatAuditMarkdown, formatAuditHtml, type PageAuditSnapshot } from '../audit';
import { parseCurlCommand, toCurlCommand, toFetchSnippet } from '../curl';
import { prepareFetchRequest, createDefaultApiRequest } from '../apiTester';
import { parseDocumentCookies, buildCookieAssignment, buildCookieDeletion } from '../storageInspector';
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

describe('Storage Inspector, Meta Preview & Safe Markdown utilities', () => {
  it('parses and formats document.cookie strings', () => {
    const entries = parseDocumentCookies('theme=dark; token=abc%20123; empty=');
    expect(entries.map((e) => [e.key, e.value])).toEqual([
      ['empty', ''],
      ['theme', 'dark'],
      ['token', 'abc 123'],
    ]);
    expect(buildCookieAssignment('a', '1 2')).toBe('a=1%202; path=/');
    expect(buildCookieDeletion('a')).toContain('1970');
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
