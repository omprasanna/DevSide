import { decodeJwt } from './jwt';
import { validateJson } from './json';
import { normalizeHex } from './color';

export type ToolId =
  | 'json'
  | 'jwt'
  | 'regex'
  | 'color'
  | 'encoders'
  | 'timestamp'
  | 'url'
  | 'generators'
  | 'diff';

export interface DetectionResult {
  tool: ToolId;
  reason: string;
}

/**
 * Inspects highlighted webpage text from the right-click context menu and picks
 * the best matching DevSide tool.
 */
export function detectToolForText(raw: string): DetectionResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { tool: 'json', reason: 'Empty selection' };
  }

  // 1. JWT check (handles optional "Bearer " prefix)
  if (decodeJwt(trimmed).valid) {
    return { tool: 'jwt', reason: 'Detected JWT token' };
  }

  // 2. JSON object or array
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    if (validateJson(trimmed).valid) {
      return { tool: 'json', reason: 'Detected JSON payload' };
    }
  }

  // 3. HTTP(S) URL
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return { tool: 'url', reason: 'Detected URL' };
  }

  // 4. Hex color
  if (trimmed.startsWith('#') && normalizeHex(trimmed)) {
    return { tool: 'color', reason: 'Detected Hex color' };
  }

  // 5. 10-digit (seconds) or 13-digit (ms) Unix timestamp
  if (/^\d{10}$/.test(trimmed) || /^\d{13}$/.test(trimmed)) {
    return { tool: 'timestamp', reason: 'Detected Unix timestamp' };
  }

  // 6. Fallback to Encoders (Base64 / URL / Hash)
  return { tool: 'encoders', reason: 'Opened in Encoders & Hash' };
}
