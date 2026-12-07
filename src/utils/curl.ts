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

/** cURL percent-encoding for `--data-urlencode` (RFC 3986 unreserved set). */
function curlEscape(str: string): string {
  return encodeURIComponent(str).replace(
    /[!'()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Applies cURL's `--data-urlencode` rules: only the value part after the first
 * `=` is encoded, a leading `=` is dropped, and bare content is fully encoded.
 */
function encodeDataUrlValue(value: string): string {
  if (value.startsWith('=')) return curlEscape(value.slice(1));
  const eq = value.indexOf('=');
  if (eq > 0) return `${value.slice(0, eq)}=${curlEscape(value.slice(eq + 1))}`;
  return curlEscape(value);
}

/**
 * Appends an already-encoded query string to a URL, preserving any fragment.
 */
function appendQuery(url: string, query: string): string {
  if (!query) return url;
  const hashIndex = url.indexOf('#');
  const base = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const fragment = hashIndex >= 0 ? url.slice(hashIndex) : '';
  const separator = base.includes('?')
    ? base.endsWith('?') || base.endsWith('&')
      ? ''
      : '&'
    : '?';
  return `${base}${separator}${query}${fragment}`;
}

/** Applies cURL's `--url-query` encoding (a leading `+` means use as-is). */
function encodeUrlQuery(value: string): string {
  return value.startsWith('+') ? value.slice(1) : encodeDataUrlValue(value);
}

/**
 * cURL flags that consume a value. Their argument must be skipped so it is not
 * mistaken for the request URL (e.g. `--max-time 10 https://...`).
 */
const CURL_VALUE_FLAGS = new Set<string>([
  '-m',
  '--max-time',
  '--connect-timeout',
  '--retry',
  '--retry-delay',
  '--retry-max-time',
  '-o',
  '--output',
  '-e',
  '--referer',
  '-b',
  '--cookie',
  '-c',
  '--cookie-jar',
  '-x',
  '--proxy',
  '-U',
  '--proxy-user',
  '--proxy-header',
  '--cert',
  '--key',
  '--cacert',
  '--capath',
  '--cert-type',
  '--key-type',
  '--pass',
  '--resolve',
  '--connect-to',
  '--interface',
  '--limit-rate',
  '--max-filesize',
  '-F',
  '--form',
  '--form-string',
  '-T',
  '--upload-file',
  '--oauth2-bearer',
  '--aws-sigv4',
  '--request-target',
  '--unix-socket',
  '--dns-servers',
  '--expect100-timeout',
  '--happy-eyeballs-timeout-ms',
  '--keepalive-time',
  '--max-redirs',
  '-w',
  '--write-out',
  '-z',
  '--time-cond',
  '-E',
  '-K',
  '--config',
  '-r',
  '--range',
  '-Y',
  '--speed-limit',
  '-y',
  '--speed-time',
  '-C',
  '--continue-at',
  '--proto',
  '--proto-redir',
  '--local-port',
  '--url-query',
  '--output-dir',
]);

/**
 * Short options that take a value. cURL accepts the argument attached directly
 * (e.g. `-XPUT`, `-H'Accept: json'`), so these must be split before matching.
 */
const SHORT_VALUE_FLAGS = new Set<string>(
  ['-X', '-H', '-d', '-A', '-u', ...CURL_VALUE_FLAGS].filter((f) => /^-[^-]$/.test(f)),
);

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
  let getMode = false;
  const headers: KeyValueItem[] = [];
  const dataChunks: Array<{ value: string; urlencode: boolean }> = [];
  const urlQueryChunks: string[] = [];
  let headerIdx = 0;

  while (idx < tokens.length) {
    const tok = tokens[idx];

    // Support both `--flag value` / `--flag=value` and short attached forms
    // such as `-XPUT` or `-H'Accept: application/json'`.
    let flag = tok;
    let inlineValue: string | null = null;
    let shortCluster = '';
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq > 2) {
        flag = tok.slice(0, eq);
        inlineValue = tok.slice(eq + 1);
      }
    } else if (tok.length > 2 && tok[0] === '-') {
      const shortFlag = tok.slice(0, 2);
      if (SHORT_VALUE_FLAGS.has(shortFlag)) {
        flag = shortFlag;
        inlineValue = tok.slice(2);
      } else {
        shortCluster = tok.slice(1);
      }
    }

    const takeValue = (): string | null => {
      if (inlineValue !== null) return inlineValue;
      if (idx + 1 < tokens.length) return tokens[++idx];
      return null;
    };

    if (shortCluster) {
      // cURL groups boolean short options (e.g. `-sI`, `-sSL`).
      if (shortCluster.includes('I')) method = 'HEAD';
      if (shortCluster.includes('G')) getMode = true;
      idx++;
      continue;
    }

    if (flag === '-X' || flag === '--request') {
      const value = takeValue();
      if (value !== null) {
        const m = value.toUpperCase() as HttpMethod;
        if (VALID_METHODS.has(m)) method = m;
      }
    } else if (flag === '-H' || flag === '--header') {
      const rawHeader = takeValue();
      if (rawHeader !== null) {
        const colon = rawHeader.indexOf(':');
        if (colon > 0) {
          headers.push({
            id: `hdr-${headerIdx++}`,
            key: rawHeader.slice(0, colon).trim(),
            value: rawHeader.slice(colon + 1).trim(),
            enabled: true,
          });
        }
      }
    } else if (
      flag === '-d' ||
      flag === '--data' ||
      flag === '--data-raw' ||
      flag === '--data-binary' ||
      flag === '--data-urlencode'
    ) {
      const value = takeValue();
      if (value !== null) {
        dataChunks.push({ value, urlencode: flag === '--data-urlencode' });
      }
    } else if (flag === '-A' || flag === '--user-agent') {
      const value = takeValue();
      if (value !== null) {
        headers.push({
          id: `hdr-${headerIdx++}`,
          key: 'User-Agent',
          value,
          enabled: true,
        });
      }
    } else if (flag === '-u' || flag === '--user') {
      const value = takeValue();
      if (value !== null) {
        const encoded = btoa(unescape(encodeURIComponent(value)));
        headers.push({
          id: `hdr-${headerIdx++}`,
          key: 'Authorization',
          value: `Basic ${encoded}`,
          enabled: true,
        });
      }
    } else if (flag === '--url') {
      const value = takeValue();
      if (value !== null) url = value;
    } else if (flag === '--url-query') {
      const value = takeValue();
      if (value !== null) urlQueryChunks.push(value);
    } else if (flag === '-G' || flag === '--get') {
      // `-G` moves all data options into the URL query instead of the body.
      getMode = true;
    } else if (flag === '-I' || flag === '--head') {
      method = 'HEAD';
    } else if (flag === '-T' || flag === '--upload-file') {
      return {
        ok: false,
        error:
          'File uploads (-T/--upload-file) are not supported by cURL import.',
      };
    } else if (flag === '-F' || flag === '--form' || flag === '--form-string') {
      // Multipart form data is not supported by the importer. Reject rather
      // than silently dropping these fields (which could turn a POST into GET).
      // Attached short forms such as `-Ffield=value` reach here as `-F` with
      // an inline value because short options are split above.
      return {
        ok: false,
        error:
          'Multipart form data (-F/--form/--form-string) is not supported by cURL import.',
      };
    } else if (CURL_VALUE_FLAGS.has(flag)) {
      // Consume the flag's argument so it cannot be mistaken for the URL.
      takeValue();
    } else if (!flag.startsWith('-') && !url) {
      url = flag;
    }

    idx++;
  }

  if (!url) {
    return { ok: false, error: 'No URL found inside the cURL command.' };
  }

  const data = dataChunks
    .map((chunk) => (chunk.urlencode ? encodeDataUrlValue(chunk.value) : chunk.value))
    .join('&');
  const hasData = dataChunks.length > 0;
  if (getMode && data) {
    url = appendQuery(url, data);
  }
  const urlQuery = urlQueryChunks.map(encodeUrlQuery).join('&');
  if (urlQuery) {
    url = appendQuery(url, urlQuery);
  }

  const body = getMode ? '' : data;
  const resolvedMethod: HttpMethod =
    method ?? (getMode ? 'GET' : hasData ? 'POST' : 'GET');
  const contentType =
    headers.find((h) => h.key.toLowerCase() === 'content-type')?.value.toLowerCase() ?? '';

  let bodyType: ParsedCurlRequest['bodyType'] = 'none';
  if (body || (hasData && !getMode)) {
    if (contentType.includes('application/x-www-form-urlencoded')) {
      bodyType = 'form';
    } else if (contentType.includes('json')) {
      bodyType = 'json';
    } else if (contentType) {
      bodyType = 'raw';
    } else {
      // cURL defaults data options to application/x-www-form-urlencoded unless
      // an explicit Content-Type overrides it. Do not infer JSON from the body.
      bodyType = 'form';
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
