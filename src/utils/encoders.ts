export type HashAlgorithm = 'SHA-1' | 'SHA-256' | 'SHA-384' | 'SHA-512';

export function encodeBase64(input: string, urlSafe = false): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const encoded = btoa(binary);
  if (!urlSafe) return encoded;
  return encoded.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64(input: string): { value?: string; error?: string } {
  const cleaned = input.trim().replace(/\s+/g, '');
  if (!cleaned) return { value: '' };

  try {
    const normalized = cleaned.replace(/-/g, '+').replace(/_/g, '/');
    const pad = (4 - (normalized.length % 4)) % 4;
    if (pad === 3) {
      return { error: 'Invalid Base64 length.' };
    }
    const binary = atob(normalized + '='.repeat(pad));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return { value: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Invalid Base64 string.' };
  }
}

export function encodeUrlText(input: string, fullUri = false): string {
  return fullUri ? encodeURI(input) : encodeURIComponent(input);
}

export function decodeUrlText(input: string, fullUri = false): { value?: string; error?: string } {
  try {
    return { value: fullUri ? decodeURI(input) : decodeURIComponent(input) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Malformed URL encoding.' };
  }
}

const HTML_ENCODE_MAP: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const HTML_NAMED_DECODE_MAP: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00A0',
  copy: '©',
  reg: '®',
  trade: '™',
  mdash: '—',
  ndash: '–',
  hellip: '…',
};

export function encodeHtmlEntities(input: string): string {
  return input.replace(/[&<>"']/g, (ch) => HTML_ENCODE_MAP[ch] ?? ch);
}

/**
 * Converts a numeric HTML entity to a string, returning the original entity
 * text when the code point is invalid. `String.fromCodePoint` throws RangeError
 * for values outside 0..0x10FFFF, which would otherwise crash the UI on input
 * such as `&#1114112;`.
 */
function numericEntityToString(code: number, fallback: string): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return fallback;
  // Lone surrogates are not valid scalar values, so leave the entity untouched.
  if (code >= 0xd800 && code <= 0xdfff) return fallback;
  return String.fromCodePoint(code);
}

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(?:#(\d+)|#x([0-9a-fA-F]+)|([a-zA-Z]+));/g, (match, dec, hex, named) => {
    if (dec) {
      return numericEntityToString(Number.parseInt(dec, 10), match);
    }
    if (hex) {
      return numericEntityToString(Number.parseInt(hex, 16), match);
    }
    if (named && Object.prototype.hasOwnProperty.call(HTML_NAMED_DECODE_MAP, named)) {
      return HTML_NAMED_DECODE_MAP[named];
    }
    return match;
  });
}

export async function computeHash(
  input: string,
  algorithm: HashAlgorithm,
  uppercase = false,
): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto API is unavailable in this context.');
  }
  const data = new TextEncoder().encode(input);
  const digest = await subtle.digest(algorithm, data);
  const hex = Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return uppercase ? hex.toUpperCase() : hex;
}
