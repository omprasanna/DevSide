export type StorageKind = 'local' | 'session' | 'cookies';

export interface StorageEntry {
  key: string;
  value: string;
  sizeBytes: number;
}

export interface PageStorageSnapshot {
  origin: string;
  local: StorageEntry[];
  session: StorageEntry[];
  cookies: StorageEntry[];
}

/**
 * Parses `document.cookie` string into key/value entries safely.
 */
export function parseDocumentCookies(cookieHeader: string): StorageEntry[] {
  const trimmed = cookieHeader.trim();
  if (!trimmed) return [];

  const entries: StorageEntry[] = [];
  for (const part of trimmed.split(';')) {
    const piece = part.trim();
    if (!piece) continue;
    const eq = piece.indexOf('=');
    const rawKey = eq >= 0 ? piece.slice(0, eq).trim() : piece;
    const rawVal = eq >= 0 ? piece.slice(eq + 1).trim() : '';
    let value = rawVal;
    try {
      value = decodeURIComponent(rawVal);
    } catch {
      // Keep raw cookie value if not percent-encoded
    }
    entries.push({
      key: rawKey,
      value,
      sizeBytes: rawKey.length + value.length,
    });
  }
  return entries.sort((a, b) => a.key.localeCompare(b.key));
}

export function buildCookieAssignment(key: string, value: string): string {
  return `${key.trim()}=${encodeURIComponent(value)}; path=/`;
}

export function buildCookieDeletion(key: string): string {
  return `${key.trim()}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
}
