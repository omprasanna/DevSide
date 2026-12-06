export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'HEAD' | 'OPTIONS';

export interface KeyValueItem {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
}

export interface ParsedCurlRequest {
  method: HttpMethod;
  url: string;
  headers: KeyValueItem[];
  body: string;
  bodyType: 'none' | 'json' | 'form' | 'raw';
}

const VALID_METHODS = new Set<HttpMethod>([
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
]);

/**
 * Tokenizes a POSIX shell command respecting single quotes, double quotes,
 * backslash escapes, and backslash-newline line continuations.
 */
export function tokenizeShellCommand(input: string): string[] {
  const joined = input.replace(/\\\r?\n/g, ' ');
  const tokens: string[] = [];
  let current = '';
  let inSingle = false;
  let inDouble = false;
  let hasToken = false;

  for (let i = 0; i < joined.length; i++) {
    const ch = joined[i];

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (inDouble) {
      if (ch === '\\' && i + 1 < joined.length) {
        const next = joined[i + 1];
        if (next === '"' || next === '\\' || next === '$' || next === '`') {
          current += next;
          i++;
          hasToken = true;
          continue;
        }
      }
      if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
      hasToken = true;
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      hasToken = true;
    } else if (ch === '"') {
      inDouble = true;
      hasToken = true;
    } else if (ch === '\\' && i + 1 < joined.length) {
      current += joined[++i];
      hasToken = true;
    } else if (/\s/.test(ch)) {
      if (hasToken) {
        tokens.push(current);
        current = '';
        hasToken = false;
      }
    } else {
      current += ch;
      hasToken = true;
    }
  }

  if (hasToken) tokens.push(current);
  return tokens;
}

export function parseCurlCommand(raw: string): { ok: true; request: ParsedCurlRequest } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, error: 'Paste a cURL command to import.' };
  }

  const tokens = tokenizeShellCommand(trimmed);
  if (tokens.length === 0) {
    return { ok: false, error: 'Could not parse cURL command.' };
  }

  let idx = 0;
  if (tokens[0].toLowerCase() === 'curl') {
    idx = 1;
  }

  let method: HttpMethod | null = null;
  let url = '';
  const headers: KeyValueItem[] = [];
  const dataChunks: string[] = [];
  let headerIdx = 0;

  while (idx < tokens.length) {
    const tok = tokens[idx];

    if ((tok === '-X' || tok === '--request') && idx + 1 < tokens.length) {
      const m = tokens[++idx].toUpperCase() as HttpMethod;
      if (VALID_METHODS.has(m)) method = m;
    } else if ((tok === '-H' || tok === '--header') && idx + 1 < tokens.length) {
      const rawHeader = tokens[++idx];
      const colon = rawHeader.indexOf(':');
      if (colon > 0) {
        headers.push({
          id: `hdr-${headerIdx++}`,
          key: rawHeader.slice(0, colon).trim(),
          value: rawHeader.slice(colon + 1).trim(),
          enabled: true,
        });
      }
    } else if (
      (tok === '-d' ||
        tok === '--data' ||
        tok === '--data-raw' ||
        tok === '--data-binary' ||
        tok === '--data-urlencode') &&
      idx + 1 < tokens.length
    ) {
      dataChunks.push(tokens[++idx]);
    } else if ((tok === '-A' || tok === '--user-agent') && idx + 1 < tokens.length) {
      headers.push({
        id: `hdr-${headerIdx++}`,
        key: 'User-Agent',
        value: tokens[++idx],
        enabled: true,
      });
    } else if ((tok === '-u' || tok === '--user') && idx + 1 < tokens.length) {
      const creds = tokens[++idx];
      const encoded = btoa(unescape(encodeURIComponent(creds)));
      headers.push({
        id: `hdr-${headerIdx++}`,
        key: 'Authorization',
        value: `Basic ${encoded}`,
        enabled: true,
      });
    } else if (tok === '--url' && idx + 1 < tokens.length) {
      url = tokens[++idx];
    } else if (!tok.startsWith('-') && !url) {
      url = tok;
    }

    idx++;
  }

  if (!url) {
    return { ok: false, error: 'No URL found inside the cURL command.' };
  }

  const body = dataChunks.join('&');
  const resolvedMethod: HttpMethod = method ?? (body ? 'POST' : 'GET');
  const contentType =
    headers.find((h) => h.key.toLowerCase() === 'content-type')?.value.toLowerCase() ?? '';

  let bodyType: ParsedCurlRequest['bodyType'] = 'none';
  if (body) {
    if (contentType.includes('application/x-www-form-urlencoded')) {
      bodyType = 'form';
    } else if (contentType.includes('json') || /^\s*[\[{]/.test(body)) {
      bodyType = 'json';
    } else {
      bodyType = 'raw';
    }
  }

  return {
    ok: true,
    request: {
      method: resolvedMethod,
      url,
      headers,
      body,
      bodyType,
    },
  };
}

function shellEscapeSingle(str: string): string {
  return `'${str.replace(/'/g, `'\\''`)}'`;
}

export function toCurlCommand(req: {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string;
}): string {
  const parts: string[] = [`curl -X ${req.method} ${shellEscapeSingle(req.url)}`];
  for (const [k, v] of Object.entries(req.headers)) {
    parts.push(`  -H ${shellEscapeSingle(`${k}: ${v}`)}`);
  }
  if (req.body && req.method !== 'GET' && req.method !== 'HEAD') {
    parts.push(`  --data-raw ${shellEscapeSingle(req.body)}`);
  }
  return parts.join(' \\\n');
}

export function toFetchSnippet(req: {
  method: HttpMethod;
  url: string;
  headers: Record<string, string>;
  body?: string;
}): string {
  const init: Record<string, unknown> = { method: req.method };
  if (Object.keys(req.headers).length > 0) {
    init.headers = req.headers;
  }
  if (req.body && req.method !== 'GET' && req.method !== 'HEAD') {
    init.body = req.body;
  }
  return `const response = await fetch(${JSON.stringify(req.url)}, ${JSON.stringify(init, null, 2)});\nconst data = await response.text();\nconsole.log(response.status, data);`;
}
