import { describe, it, expect } from 'vitest';
import { formatJson, minifyJson, validateJson, matchesJsonQuery, offsetToLineColumn } from '../json';
import { decodeJwt, decodeBase64Url, formatRelativeSeconds, SAMPLE_JWT } from '../jwt';
import { encodeBase64 } from '../encoders';
import { evaluateRegex, REGEX_PRESETS, MAX_REGEX_INPUT_LENGTH } from '../regex';

describe('JSON utilities', () => {
  it('formats and minifies valid JSON cleanly', () => {
    const raw = '{"b":2,"a":[1,true,null]}';
    const two = formatJson(raw, 2);
    expect(two.validation.valid).toBe(true);
    expect(two.output).toBe('{\n  "b": 2,\n  "a": [\n    1,\n    true,\n    null\n  ]\n}');

    const four = formatJson(raw, 4);
    expect(four.output).toContain('    "b": 2');

    const min = minifyJson(two.output!);
    expect(min.output).toBe(raw);
  });

  it('reports line and column for invalid JSON', () => {
    const broken = '{\n  "ok": true,\n  "bad": [1, 2, ]\n}';
    const res = validateJson(broken);
    expect(res.valid).toBe(false);
    expect(res.error).toBeTruthy();
    expect(res.line).toBeGreaterThanOrEqual(1);
    expect(res.column).toBeGreaterThanOrEqual(1);
  });

  it('handles empty input and computes offsetToLineColumn accurately', () => {
    expect(validateJson('   ').valid).toBe(false);
    expect(offsetToLineColumn('abc\ndef\nghi', 5)).toEqual({ line: 2, column: 2 });
  });

  it('filters nested JSON tree by key or value case-insensitively', () => {
    const data = { user: { name: 'Ada', roles: ['admin', 'dev'], active: null } };
    expect(matchesJsonQuery(null, data, 'ADA')).toBe(true);
    expect(matchesJsonQuery(null, data, 'roles')).toBe(true);
    expect(matchesJsonQuery(null, data, 'null')).toBe(true);
    expect(matchesJsonQuery(null, data, 'nonexistent')).toBe(false);
  });
});

describe('JWT utilities', () => {
  it('decodes valid JWT and supports Bearer prefix + UTF-8 claims', () => {
    const res = decodeJwt(`Bearer ${SAMPLE_JWT}`, 1750000000 * 1000);
    expect(res.valid).toBe(true);
    expect(res.header?.alg).toBe('HS256');
    expect(res.payload?.sub).toBe('devside_42');
    expect(res.status).toBe('valid');
    expect(res.timestamps?.length).toBe(2);

    // UTF-8 Base64URL test ("नमस्ते 🚀")
    const utf8Payload = encodeBase64(JSON.stringify({ msg: 'नमस्ते 🚀' }), true);
    const header = encodeBase64(JSON.stringify({ alg: 'none' }), true);
    const utf8Jwt = decodeJwt(`${header}.${utf8Payload}.sig`);
    expect(utf8Jwt.valid).toBe(true);
    expect(utf8Jwt.payload?.msg).toBe('नमस्ते 🚀');
    expect(utf8Jwt.status).toBe('no-expiry');
  });

  it('detects expired and not-yet-valid tokens accurately', () => {
    const expired = decodeJwt(SAMPLE_JWT, 1950000000 * 1000);
    expect(expired.valid).toBe(true);
    expect(expired.status).toBe('expired');
    expect(expired.statusDetail).toContain('Expired');

    const header = encodeBase64('{"alg":"HS256"}', true);
    const futurePayload = encodeBase64(JSON.stringify({ nbf: 2000000000, exp: 2100000000 }), true);
    const nbfRes = decodeJwt(`${header}.${futurePayload}.sig`, 1900000000 * 1000);
    expect(nbfRes.status).toBe('not-yet-valid');
  });

  it('handles out-of-range JWT timestamps without throwing RangeError', () => {
    const header = encodeBase64('{"alg":"HS256"}', true);
    const hugePayload = encodeBase64(JSON.stringify({ iat: 1e20, nbf: -1e20, exp: 1e20 }), true);
    const res = decodeJwt(`${header}.${hugePayload}.sig`, 1750000000 * 1000);
    expect(res.valid).toBe(true);
    expect(res.timestamps).toEqual([]);
    expect(res.status).toBe('valid');
    expect(res.statusDetail).toContain('out of Date range');
  });

  it('rejects malformed tokens gracefully', () => {
    expect(decodeJwt('').valid).toBe(false);
    expect(decodeJwt('only.two').valid).toBe(false);
    expect(decodeJwt('!!!.@@@.sig').valid).toBe(false);
    expect(() => decodeBase64Url('bad*char')).toThrow();
    expect(formatRelativeSeconds(100, 102)).toBe('just now');
  });
});

describe('Regex utilities', () => {
  it('matches groups, named groups, and builds highlight segments', () => {
    const res = evaluateRegex('(?<user>[a-z]+)@(?<host>[a-z]+)', ['g', 'i'], 'Hi Ada@dev and Bob@ops!');
    expect(res.valid).toBe(true);
    expect(res.matches).toHaveLength(2);
    expect(res.matches[0].namedGroups).toEqual({ user: 'Ada', host: 'dev' });
    expect(res.segments.filter((s) => s.isMatch).map((s) => s.text)).toEqual(['Ada@dev', 'Bob@ops']);
  });

  it('prevents infinite loops on zero-length matches and handles invalid syntax', () => {
    const zeroLen = evaluateRegex('^|$', ['g', 'm'], 'a\nb');
    expect(zeroLen.valid).toBe(true);
    expect(zeroLen.matches.length).toBeGreaterThan(0);

    const invalid = evaluateRegex('[unclosed', ['g'], 'test');
    expect(invalid.valid).toBe(false);
    expect(invalid.error).toBeTruthy();
  });

  it('validates all built-in regex presets against their samples', () => {
    for (const preset of REGEX_PRESETS) {
      const res = evaluateRegex(preset.pattern, preset.flags, preset.sample);
      expect(res.valid).toBe(true);
      expect(res.matches.length).toBeGreaterThan(0);
    }
  });

  it('rejects test strings above the size limit instead of evaluating them', () => {
    const oversized = 'a'.repeat(MAX_REGEX_INPUT_LENGTH + 1);
    const res = evaluateRegex('a', ['g'], oversized);
    expect(res.valid).toBe(false);
    expect(res.error).toContain('too large');
    expect(res.matches).toHaveLength(0);

    const atLimit = evaluateRegex('a', [], 'a');
    expect(atLimit.valid).toBe(true);
  });
});
