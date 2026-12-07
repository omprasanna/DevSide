import { describe, it, expect } from 'vitest';
import { getColorFormats, parseCssColorToHex, contrastRatio } from '../color';
import {
  encodeBase64,
  decodeBase64,
  encodeUrlText,
  decodeUrlText,
  encodeHtmlEntities,
  decodeHtmlEntities,
  computeHash,
} from '../encoders';
import { convertEpochInput, parseCronExpression, parseCronField } from '../timestamp';
import { parseUrlString, rebuildUrlString, SAMPLE_URL } from '../url';
import { generateUuidV4, generateUlid, generateNanoId, generateSecret, generateHexToken } from '../generators';
import { computeLineDiff } from '../diff';
import { detectToolForText } from '../detect';
import { SAMPLE_JWT } from '../jwt';

describe('Color utilities', () => {
  it('converts hex & rgb CSS strings and calculates WCAG contrast accurately', () => {
    const white = getColorFormats('#fff');
    expect(white?.hex).toBe('#ffffff');
    expect(white?.rgbString).toBe('rgb(255, 255, 255)');
    expect(white?.contrastBlack.ratio).toBeCloseTo(21, 1);
    expect(white?.contrastBlack.grade).toBe('AAA');
    expect(white?.contrastWhite.grade).toBe('Fail');

    expect(parseCssColorToHex('rgba(14, 165, 233, 0.8)')).toBe('#0ea5e9');
    expect(parseCssColorToHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(parseCssColorToHex('transparent')).toBeNull();
    expect(contrastRatio({ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }).grade).toBe('AAA');
    expect(getColorFormats('not-a-color')).toBeNull();
  });
});

describe('Encoders & Hashing utilities', () => {
  it('round-trips UTF-8 Base64 (standard and URL-safe), URL, and HTML entities', () => {
    const sample = 'Hello DevSide ⚡ & <script>"test"</script>';
    const b64 = encodeBase64(sample);
    expect(decodeBase64(b64).value).toBe(sample);
    const b64Url = encodeBase64(sample, true);
    expect(b64Url).not.toMatch(/[+/=]/);
    expect(decodeBase64(b64Url).value).toBe(sample);
    expect(decodeBase64('***invalid***').error).toBeTruthy();

    const urlEnc = encodeUrlText('a=1&b=hello world');
    expect(decodeUrlText(urlEnc).value).toBe('a=1&b=hello world');
    expect(decodeUrlText('%E0%A4%A').error).toBeTruthy();

    const htmlEnc = encodeHtmlEntities('<div class="a">&</div>');
    expect(htmlEnc).toBe('&lt;div class=&quot;a&quot;&gt;&amp;&lt;/div&gt;');
    expect(decodeHtmlEntities(htmlEnc)).toBe('<div class="a">&</div>');
    expect(decodeHtmlEntities('&#x1F680;')).toBe('🚀');
    // Invalid code points must be left untouched instead of throwing RangeError
    expect(decodeHtmlEntities('&#1114112;')).toBe('&#1114112;');
    expect(decodeHtmlEntities('&#xD800;')).toBe('&#xD800;');
  });

  it('computes offline SHA-256 hash matching NIST test vector', async () => {
    const sha256 = await computeHash('abc', 'SHA-256');
    expect(sha256).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});

describe('Timestamp & Cron utilities', () => {
  it('auto-detects seconds vs milliseconds and parses ISO dates', () => {
    const sec = convertEpochInput('1700000000', 1700003600 * 1000);
    expect(sec.valid).toBe(true);
    expect(sec.detectedUnit).toBe('seconds');
    expect(sec.milliseconds).toBe(1700000000000);

    const ms = convertEpochInput('1700000000000', 1700003600 * 1000);
    expect(ms.valid).toBe(true);
    expect(ms.detectedUnit).toBe('milliseconds');
    expect(ms.seconds).toBe(1700000000);

    const iso = convertEpochInput('2026-12-05T00:00:00Z');
    expect(iso.valid).toBe(true);
    expect(iso.iso).toBe('2026-12-05T00:00:00.000Z');

    expect(convertEpochInput('not-a-date').valid).toBe(false);
  });

  it('parses valid cron expressions and rejects malformed ones', () => {
    const cron = parseCronExpression('*/15 * * * *', new Date('2026-01-01T00:00:00Z'), 3);
    expect(cron.valid).toBe(true);
    expect(cron.description).toContain('Every 15 minutes');
    expect(cron.nextRuns).toHaveLength(3);

    const weekday = parseCronExpression('30 9 * * MON-FRI', new Date('2026-01-01T00:00:00Z'), 2);
    expect(weekday.valid).toBe(true);
    expect(weekday.nextRuns).toHaveLength(2);

    const weekendWrap = parseCronExpression('0 10 * * FRI-SUN', new Date('2026-01-01T00:00:00Z'), 3);
    expect(weekendWrap.valid).toBe(true);
    expect(weekendWrap.nextRuns).toHaveLength(3);

    expect(parseCronExpression('* * *').valid).toBe(false);
    expect(parseCronExpression('99 * * * *').valid).toBe(false);
  });

  it('expands day-of-week ranges from raw endpoints before normalizing', () => {
    expect([...(parseCronField('7-7', 0, 6).values ?? [])]).toEqual([0]);
    expect([...(parseCronField('5-7', 0, 6).values ?? [])]).toEqual([5, 6, 0]);
    expect([...(parseCronField('0-7', 0, 6).values ?? [])]).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect([...(parseCronField('1-7', 0, 6).values ?? [])]).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect([...(parseCronField('7-2', 0, 6).values ?? [])]).toEqual([0, 1, 2]);

    const dayNames = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
    expect([...(parseCronField('SUN-7', 0, 6, dayNames).values ?? [])]).toEqual([
      0, 1, 2, 3, 4, 5, 6,
    ]);
    expect([...(parseCronField('FRI-SUN', 0, 6, dayNames).values ?? [])]).toEqual([5, 6, 0]);
    expect([...(parseCronField('SUN-SUN', 0, 6, dayNames).values ?? [])]).toEqual([0]);

    // Non-day-of-week ranges do not wrap.
    expect(parseCronField('50-10', 0, 59).error).toBeDefined();
  });
});

describe('URL, Generators, Diff & Context Detection utilities', () => {
  it('parses and rebuilds URLs with enabled/disabled query params', () => {
    const parsed = parseUrlString(SAMPLE_URL);
    expect(parsed.valid).toBe(true);
    expect(parsed.params).toHaveLength(4);

    const filtered = parsed.params.map((p) => (p.key === 'sort' ? { ...p, enabled: false } : p));
    const rebuilt = rebuildUrlString(
      {
        protocol: parsed.protocol!,
        host: parsed.host!,
        pathname: parsed.pathname!,
        hash: parsed.hash!,
      },
      filtered,
    );
    expect(rebuilt).not.toContain('sort=desc');
    expect(rebuilt).toContain('#results');

    // Preserves URL credentials (user:pass@ and user@) when rebuilding
    const authParsed = parseUrlString('https://user:pass@example.com:8443/api?a=1&b=2#top');
    expect(authParsed.valid).toBe(true);
    expect(authParsed.username).toBe('user');
    expect(authParsed.password).toBe('pass');
    const authRebuilt = rebuildUrlString(
      {
        protocol: authParsed.protocol!,
        username: authParsed.username,
        password: authParsed.password,
        host: authParsed.host!,
        pathname: authParsed.pathname!,
        hash: authParsed.hash!,
      },
      authParsed.params.filter((p) => p.key !== 'b'),
    );
    expect(authRebuilt).toBe('https://user:pass@example.com:8443/api?a=1#top');

    const userOnly = parseUrlString('https://token@example.com/?x=1');
    expect(
      rebuildUrlString(
        {
          protocol: userOnly.protocol!,
          username: userOnly.username,
          password: userOnly.password,
          host: userOnly.host!,
          pathname: userOnly.pathname!,
          hash: userOnly.hash!,
        },
        userOnly.params,
      ),
    ).toBe('https://token@example.com/?x=1');
  });

  it('generates valid UUID v4, ULID, NanoID, Secret, and Hex tokens', () => {
    expect(generateUuidV4()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(generateUlid()).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
    expect(generateNanoId(16)).toHaveLength(16);
    const secret = generateSecret({ length: 24, uppercase: true, lowercase: true, digits: true, symbols: true });
    expect(secret.value).toHaveLength(24);
    expect(secret.entropyBits).toBeGreaterThan(100);
    expect(generateHexToken(16)).toMatch(/^[0-9a-f]{32}$/);
  });

  it('computes inline diffs and supports canonicalized JSON diffing', () => {
    const diff = computeLineDiff('a\nb\nc', 'a\nx\nc\nd');
    expect(diff.added).toBe(2);
    expect(diff.removed).toBe(1);
    expect(diff.unchanged).toBe(2);

    const jsonDiff = computeLineDiff('{"b":2,"a":1}', '{"a":1,"b":2}', { normalizeJson: true });
    expect(jsonDiff.added).toBe(0);
    expect(jsonDiff.removed).toBe(0);

    const huge = Array.from({ length: 1500 }, (_, i) => `line-${i}`).join('\n');
    const guarded = computeLineDiff(huge, huge);
    expect(guarded.error).toContain('too large');
  });

  it('auto-detects selected text for right-click context menu routing', () => {
    expect(detectToolForText(SAMPLE_JWT).tool).toBe('jwt');
    expect(detectToolForText('{"ok":true}').tool).toBe('json');
    expect(detectToolForText('https://example.com/test?a=1').tool).toBe('url');
    expect(detectToolForText('#0ea5e9').tool).toBe('color');
    expect(detectToolForText('1730000000').tool).toBe('timestamp');
    expect(detectToolForText('SGVsbG8=').tool).toBe('encoders');
  });
});
