import { encodeBase64 } from './encoders';
import type { HttpMethod, KeyValueItem } from './curl';

export type AuthType = 'none' | 'bearer' | 'basic' | 'apikey';
export type BodyType = 'none' | 'json' | 'form' | 'raw';

export interface ApiAuthConfig {
  type: AuthType;
  bearerToken: string;
  basicUser: string;
  basicPass: string;
  apiKeyName: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
}

export interface ApiRequestConfig {
  id: string;
  name: string;
  method: HttpMethod;
  url: string;
  params: KeyValueItem[];
  headers: KeyValueItem[];
  auth: ApiAuthConfig;
  bodyType: BodyType;
  body: string;
  formFields: KeyValueItem[];
}

export interface PreparedFetchRequest {
  url: string;
  method: HttpMethod;
  headers: Record<string, string>;
  body?: string;
}

export const DEFAULT_API_AUTH: ApiAuthConfig = {
  type: 'none',
  bearerToken: '',
  basicUser: '',
  basicPass: '',
  apiKeyName: 'X-API-Key',
  apiKeyValue: '',
  apiKeyIn: 'header',
};

export function createDefaultApiRequest(): ApiRequestConfig {
  return {
    id: `req-${Date.now()}`,
    name: 'Untitled Request',
    method: 'GET',
    url: 'https://jsonplaceholder.typicode.com/todos/1',
    params: [],
    headers: [
      { id: 'h-accept', key: 'Accept', value: 'application/json', enabled: true },
    ],
    auth: { ...DEFAULT_API_AUTH },
    bodyType: 'none',
    body: '',
    formFields: [],
  };
}

/**
 * Combines URL, enabled query params, auth headers/params, headers, and body into
 * a ready-to-send fetch configuration.
 */
export function prepareFetchRequest(
  config: ApiRequestConfig,
): { ok: true; prepared: PreparedFetchRequest } | { ok: false; error: string } {
  const trimmedUrl = config.url.trim();
  if (!trimmedUrl) {
    return { ok: false, error: 'Enter a request URL.' };
  }

  let candidate = trimmedUrl;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `https://${candidate}`;
  }

  let urlObj: URL;
  try {
    urlObj = new URL(candidate);
  } catch {
    return { ok: false, error: 'Invalid request URL.' };
  }

  if (urlObj.protocol !== 'http:' && urlObj.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported.' };
  }

  for (const param of config.params) {
    if (!param.enabled || !param.key.trim()) continue;
    urlObj.searchParams.append(param.key.trim(), param.value);
  }

  const headers: Record<string, string> = {};
  for (const h of config.headers) {
    if (!h.enabled || !h.key.trim()) continue;
    headers[h.key.trim()] = h.value;
  }

  const hasHeader = (name: string) =>
    Object.keys(headers).some((k) => k.toLowerCase() === name.toLowerCase());

  // Apply Auth
  if (config.auth.type === 'bearer' && config.auth.bearerToken.trim()) {
    const cleanToken = config.auth.bearerToken.trim().replace(/^Bearer\s+/i, '');
    headers['Authorization'] = `Bearer ${cleanToken}`;
  } else if (config.auth.type === 'basic' && (config.auth.basicUser || config.auth.basicPass)) {
    const encoded = encodeBase64(`${config.auth.basicUser}:${config.auth.basicPass}`);
    headers['Authorization'] = `Basic ${encoded}`;
  } else if (config.auth.type === 'apikey' && config.auth.apiKeyName.trim()) {
    if (config.auth.apiKeyIn === 'query') {
      urlObj.searchParams.set(config.auth.apiKeyName.trim(), config.auth.apiKeyValue);
    } else {
      headers[config.auth.apiKeyName.trim()] = config.auth.apiKeyValue;
    }
  }

  // Apply Body for methods that support payloads
  let body: string | undefined;
  if (config.method !== 'GET' && config.method !== 'HEAD') {
    if (config.bodyType === 'json' && config.body.trim()) {
      body = config.body;
      if (!hasHeader('Content-Type')) {
        headers['Content-Type'] = 'application/json';
      }
    } else if (config.bodyType === 'form') {
      const sp = new URLSearchParams();
      for (const f of config.formFields) {
        if (!f.enabled || !f.key.trim()) continue;
        sp.append(f.key.trim(), f.value);
      }
      body = sp.toString();
      if (!hasHeader('Content-Type')) {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
      }
    } else if (config.bodyType === 'raw' && config.body) {
      body = config.body;
      if (!hasHeader('Content-Type')) {
        headers['Content-Type'] = 'text/plain; charset=utf-8';
      }
    }
  }

  return {
    ok: true,
    prepared: {
      url: urlObj.toString(),
      method: config.method,
      headers,
      body,
    },
  };
}
