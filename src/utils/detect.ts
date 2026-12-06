import { decodeJwt } from './jwt';
import { validateJson } from './json';
import { normalizeHex } from './color';

export type ToolCategory = 'data' | 'web' | 'inspect' | 'utils';

export type ToolId =
  | 'json'
  | 'jwt'
  | 'regex'
  | 'diff'
  | 'api'
  | 'storage'
  | 'url'
  | 'color'
  | 'screenshot'
  | 'audit'
  | 'layout'
  | 'meta'
  | 'encoders'
  | 'timestamp'
  | 'generators'
  | 'notes';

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

  // 1. cURL command check
  if (/^curl\s+/i.test(trimmed)) {
    return { tool: 'api', reason: 'Detected cURL command' };
  }

  // 2. JWT check (handles optional "Bearer " prefix)
  if (decodeJwt(trimmed).valid) {
    return { tool: 'jwt', reason: 'Detected JWT token' };
  }

  // 3. JSON object or array
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    if (validateJson(trimmed).valid) {
      return { tool: 'json', reason: 'Detected JSON payload' };
    }
  }

  // 4. HTTP(S) URL
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return { tool: 'url', reason: 'Detected URL' };
  }

  // 5. Hex color
  if (trimmed.startsWith('#') && normalizeHex(trimmed)) {
    return { tool: 'color', reason: 'Detected Hex color' };
  }

  // 6. 10-digit (seconds) or 13-digit (ms) Unix timestamp
  if (/^\d{10}$/.test(trimmed) || /^\d{13}$/.test(trimmed)) {
    return { tool: 'timestamp', reason: 'Detected Unix timestamp' };
  }

  // 7. Fallback to Encoders (Base64 / URL / Hash)
  return { tool: 'encoders', reason: 'Opened in Encoders & Hash' };
}
