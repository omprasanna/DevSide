export type StorageKind = 'local' | 'session' | 'cookies';

export interface StorageEntry {
  key: string;
  value: string;
  sizeBytes: number;
}

export interface PageStorageSnapshot {
  origin: string;
  pathname: string;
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

export function buildCookieAssignment(
  key: string,
  value: string,
  path: string = '/',
  domain: string = '',
): string {
  const domainAttr = domain ? `; domain=${domain}` : '';
  return `${key.trim()}=${encodeURIComponent(value)}; path=${path}${domainAttr}`;
}

export function buildCookieDeletion(key: string, path = '/', domain = ''): string {
  const domainAttr = domain ? `; domain=${domain}` : '';
  return `${key.trim()}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}${domainAttr}`;
}

/**
 * Every cookie path that could have produced the cookie visible on this page:
 * `/` plus each directory prefix of the current pathname. `document.cookie`
 * does not expose the path, so deletion has to be attempted against each one.
 */
export function cookiePathCandidates(pathname: string): string[] {
  const paths = new Set<string>(['/']);
  let current = pathname || '/';
  while (current && current !== '/') {
    paths.add(current);
    const slash = current.lastIndexOf('/');
    if (slash >= 0) {
      const dirPrefix = current.slice(0, slash + 1);
      if (dirPrefix) paths.add(dirPrefix);
    }
    current = slash > 0 ? current.slice(0, slash) : '/';
  }
  return Array.from(paths);
}

/**
 * Candidate `Domain` attributes for deletion. The empty string targets a
 * host-only cookie; parent domains cover cookies set with `Domain=.example.com`.
 */
export function cookieDomainCandidates(hostname: string): string[] {
  const candidates: string[] = [''];
  const host = hostname.trim().toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.includes(':') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host)
  ) {
    return candidates;
  }
  const parts = host.split('.').filter(Boolean);
  for (let i = 0; i < parts.length - 1; i++) {
    const domain = parts.slice(i).join('.');
    if (domain.includes('.') && !candidates.includes(domain)) {
      candidates.push(domain);
    }
  }
  return candidates;
}
