export type JwtStatus = 'valid' | 'expired' | 'not-yet-valid' | 'no-expiry';

export interface JwtTimestampClaim {
  key: 'iat' | 'exp' | 'nbf';
  label: string;
  unix: number;
  iso: string;
  local: string;
  relative: string;
}

export interface JwtDecodeResult {
  valid: boolean;
  error?: string;
  header?: Record<string, unknown>;
  payload?: Record<string, unknown>;
  signature?: string;
  status?: JwtStatus;
  statusDetail?: string;
  timestamps?: JwtTimestampClaim[];
}

export const SAMPLE_JWT =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.' +
  'eyJzdWIiOiJkZXZzaWRlXzQyIiwibmFtZSI6IkRldlNpZGUgVXNlciIsInJvbGUiOiJkZXZlbG9wZXIiLCJpYXQiOjE3MzAwMDAwMDAsImV4cCI6MTg5MzQ1NjAwMH0.' +
  'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';

/**
 * Decodes a Base64URL string into UTF-8 text without external libraries.
 */
export function decodeBase64Url(segment: string): string {
  if (!/^[A-Za-z0-9_-]*$/.test(segment)) {
    throw new Error('Contains invalid Base64URL characters');
  }
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const paddingNeeded = (4 - (normalized.length % 4)) % 4;
  if (paddingNeeded === 3) {
    throw new Error('Malformed Base64URL length');
  }
  const padded = normalized + '='.repeat(paddingNeeded);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

/**
 * Formats a human-readable relative delta between two epoch timestamps (seconds).
 */
export function formatRelativeSeconds(targetSeconds: number, nowSeconds: number): string {
  const diff = Math.round(targetSeconds - nowSeconds);
  const abs = Math.abs(diff);

  if (abs < 5) return 'just now';

  const days = Math.floor(abs / 86400);
  const hours = Math.floor((abs % 86400) / 3600);
  const minutes = Math.floor((abs % 3600) / 60);
  const seconds = abs % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0 && days === 0) parts.push(`${minutes}m`);
  if (seconds > 0 && days === 0 && hours === 0) parts.push(`${seconds}s`);

  const span = parts.slice(0, 2).join(' ') || `${abs}s`;
  return diff > 0 ? `in ${span}` : `${span} ago`;
}

export function decodeJwt(token: string, nowMs: number = Date.now()): JwtDecodeResult {
  const trimmed = token.trim().replace(/^Bearer\s+/i, '');
  if (!trimmed) {
    return { valid: false, error: 'Paste a JWT string to decode.' };
  }

  const parts = trimmed.split('.');
  if (parts.length !== 3) {
    return {
      valid: false,
      error: `Expected 3 dot-separated segments (header.payload.signature), found ${parts.length}.`,
    };
  }

  const [rawHeader, rawPayload, rawSignature] = parts;
  if (!rawHeader || !rawPayload) {
    return { valid: false, error: 'JWT header and payload segments cannot be empty.' };
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;

  try {
    const parsedHeader: unknown = JSON.parse(decodeBase64Url(rawHeader));
    if (!parsedHeader || typeof parsedHeader !== 'object' || Array.isArray(parsedHeader)) {
      return { valid: false, error: 'JWT header must decode to a JSON object.' };
    }
    header = parsedHeader as Record<string, unknown>;
  } catch (err) {
    return {
      valid: false,
      error: `Invalid JWT header: ${err instanceof Error ? err.message : 'decode failed'}`,
    };
  }

  try {
    const parsedPayload: unknown = JSON.parse(decodeBase64Url(rawPayload));
    if (!parsedPayload || typeof parsedPayload !== 'object' || Array.isArray(parsedPayload)) {
      return { valid: false, error: 'JWT payload must decode to a JSON object.' };
    }
    payload = parsedPayload as Record<string, unknown>;
  } catch (err) {
    return {
      valid: false,
      error: `Invalid JWT payload: ${err instanceof Error ? err.message : 'decode failed'}`,
    };
  }

  const MAX_DATE_MS = 8.64e15;
  const isValidDateSeconds = (sec: number) =>
    Number.isFinite(sec) && Math.abs(sec * 1000) <= MAX_DATE_MS;

  const nowSec = Math.floor(nowMs / 1000);
  const claimDefs: Array<{ key: 'iat' | 'exp' | 'nbf'; label: string }> = [
    { key: 'iat', label: 'Issued At (iat)' },
    { key: 'nbf', label: 'Not Before (nbf)' },
    { key: 'exp', label: 'Expires At (exp)' },
  ];

  const timestamps: JwtTimestampClaim[] = [];
  for (const def of claimDefs) {
    const val = payload[def.key];
    if (typeof val === 'number' && isValidDateSeconds(val)) {
      const date = new Date(val * 1000);
      if (!Number.isNaN(date.getTime())) {
        timestamps.push({
          key: def.key,
          label: def.label,
          unix: val,
          iso: date.toISOString(),
          local: date.toLocaleString(),
          relative: formatRelativeSeconds(val, nowSec),
        });
      }
    }
  }

  const exp = typeof payload.exp === 'number' && Number.isFinite(payload.exp) ? payload.exp : undefined;
  const nbf = typeof payload.nbf === 'number' && Number.isFinite(payload.nbf) ? payload.nbf : undefined;

  let status: JwtStatus = 'no-expiry';
  let statusDetail = 'No exp claim present';

  // Expiry wins over `nbf`: a token past its `exp` is invalid even if its
  // `nbf` claim is also (inconsistently) in the future.
  if (exp !== undefined && nowSec >= exp) {
    status = 'expired';
    statusDetail = isValidDateSeconds(exp)
      ? `Expired ${formatRelativeSeconds(exp, nowSec)}`
      : 'Expired (timestamp out of Date range)';
  } else if (nbf !== undefined && nowSec < nbf) {
    status = 'not-yet-valid';
    statusDetail = isValidDateSeconds(nbf)
      ? `Active ${formatRelativeSeconds(nbf, nowSec)}`
      : 'Not yet valid (timestamp out of Date range)';
  } else if (exp !== undefined) {
    status = 'valid';
    statusDetail = isValidDateSeconds(exp)
      ? `Expires ${formatRelativeSeconds(exp, nowSec)}`
      : 'Valid (timestamp out of Date range)';
  }

  return {
    valid: true,
    header,
    payload,
    signature: rawSignature,
    status,
    statusDetail,
    timestamps,
  };
}
