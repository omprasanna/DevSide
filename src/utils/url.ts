export interface QueryParamRow {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface ParsedUrlResult {
  valid: boolean;
  error?: string;
  protocol?: string;
  origin?: string;
  username?: string;
  password?: string;
  host?: string;
  hostname?: string;
  port?: string;
  pathname?: string;
  hash?: string;
  params: QueryParamRow[];
}

export const SAMPLE_URL =
  'https://api.example.com:8443/v2/search?q=devside+toolkit&page=1&sort=desc&filter=offline#results';

export function parseUrlString(raw: string): ParsedUrlResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: 'Paste a URL or grab the active tab URL.', params: [] };
  }

  let candidate = trimmed;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);
    const params: QueryParamRow[] = [];
    let idx = 0;
    url.searchParams.forEach((value, key) => {
      params.push({
        id: `qp-${idx++}`,
        key,
        value,
        enabled: true,
      });
    });

    return {
      valid: true,
      protocol: url.protocol,
      origin: url.origin,
      username: url.username,
      password: url.password,
      host: url.host,
      hostname: url.hostname,
      port: url.port,
      pathname: url.pathname,
      hash: url.hash,
      params,
    };
  } catch {
    return { valid: false, error: 'Invalid URL format.', params: [] };
  }
}

export function rebuildUrlString(
  base: {
    protocol: string;
    username?: string;
    password?: string;
    host: string;
    pathname: string;
    hash: string;
  },
  params: QueryParamRow[],
): string {
  const search = new URLSearchParams();
  for (const row of params) {
    if (!row.enabled) continue;
    if (row.key === '' && row.value === '') continue;
    search.append(row.key, row.value);
  }
  const query = search.toString();
  const path = base.pathname.startsWith('/') ? base.pathname : `/${base.pathname}`;
  const hash = base.hash ? (base.hash.startsWith('#') ? base.hash : `#${base.hash}`) : '';
  let credentials = '';
  if (base.username || base.password) {
    credentials = base.password
      ? `${base.username ?? ''}:${base.password}@`
      : `${base.username}@`;
  }
  return `${base.protocol}//${credentials}${base.host}${path}${query ? `?${query}` : ''}${hash}`;
}
