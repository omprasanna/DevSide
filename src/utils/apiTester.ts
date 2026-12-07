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

  // Build the payload regardless of method first, so GET/HEAD bodies are
  // reported instead of being silently dropped.
  let body: string | undefined;
  let bodyContentType: string | undefined;
  if (config.bodyType === 'json' && config.body.trim()) {
    body = config.body;
    bodyContentType = 'application/json';
  } else if (config.bodyType === 'form') {
    const enabledFormFields = config.formFields.filter(
      (f) => f.enabled && f.key.trim(),
    );
    if (enabledFormFields.length === 0 && config.body.trim()) {
      // Only fall back to the raw body when it cannot be represented as form
      // rows (e.g. JSON imported with cURL's default form content type). If
      // the body is form-encoded it came from rows, so removing/disabling
      // those rows must not send the original fields again.
      if (formFieldsFromBody(config.body).length === 0) {
        body = config.body;
      } else {
        body = '';
      }
    } else {
      const sp = new URLSearchParams();
      for (const f of config.formFields) {
        if (!f.enabled || !f.key.trim()) continue;
        sp.append(f.key.trim(), f.value);
      }
      body = sp.toString();
    }
    bodyContentType = 'application/x-www-form-urlencoded';
  } else if (config.bodyType === 'raw' && config.body) {
    body = config.body;
    bodyContentType = 'text/plain; charset=utf-8';
  }

  if (config.method === 'GET' || config.method === 'HEAD') {
    if (body) {
      return {
        ok: false,
        error: `${config.method} requests cannot include a request body. Remove the body or choose another method.`,
      };
    }
    body = undefined;
  } else if (body !== undefined && bodyContentType && !hasHeader('Content-Type')) {
    headers['Content-Type'] = bodyContentType;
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

/**
 * Converts a URL-encoded form body into editor rows so imported form requests
 * are actually sent (the form encoder serializes `formFields`, not `body`).
 */
export function formFieldsFromBody(body: string): KeyValueItem[] {
  const trimmed = body.trim();
  // Only split bodies that actually look like form pairs. Otherwise a raw JSON
  // or plain-text body imported with cURL's default form content type would be
  // rewritten into `key=` pairs when re-sent.
  if (!trimmed || /^[\[{]/.test(trimmed)) return [];
  const parts = trimmed.split('&').filter(Boolean);
  if (parts.length === 0 || parts.some((part) => !part.includes('='))) return [];

  const params = new URLSearchParams(trimmed);
  const fields: KeyValueItem[] = [];
  let idx = 0;
  params.forEach((value, key) => {
    fields.push({ id: `form-${idx++}`, key, value, enabled: true });
  });
  return fields;
}

const API_METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];
const AUTH_TYPES: AuthType[] = ['none', 'bearer', 'basic', 'apikey'];
const BODY_TYPES: BodyType[] = ['none', 'json', 'form', 'raw'];

function sanitizeKeyValueList(input: unknown): KeyValueItem[] {
  if (!Array.isArray(input)) return [];
  const rows: KeyValueItem[] = [];
  input.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return;
    const row = item as Record<string, unknown>;
    rows.push({
      id: typeof row.id === 'string' && row.id ? row.id : `kv-${Date.now()}-${idx}`,
      key: typeof row.key === 'string' ? row.key : '',
      value: typeof row.value === 'string' ? row.value : '',
      enabled: typeof row.enabled === 'boolean' ? row.enabled : true,
    });
  });
  return rows;
}

/**
 * Validates untrusted request data (e.g. an imported collection file) and fills
 * in safe defaults. Invalid entries return `null` so they can be skipped rather
 * than crashing the request builder.
 */
export function sanitizeApiRequest(input: unknown): ApiRequestConfig | null {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;

  const method =
    typeof raw.method === 'string' &&
    (API_METHODS as string[]).includes(raw.method.toUpperCase())
      ? (raw.method.toUpperCase() as HttpMethod)
      : 'GET';

  const bodyType =
    typeof raw.bodyType === 'string' && (BODY_TYPES as string[]).includes(raw.bodyType)
      ? (raw.bodyType as BodyType)
      : 'none';

  const authRaw =
    raw.auth && typeof raw.auth === 'object' && !Array.isArray(raw.auth)
      ? (raw.auth as Record<string, unknown>)
      : {};
  const authType =
    typeof authRaw.type === 'string' && (AUTH_TYPES as string[]).includes(authRaw.type)
      ? (authRaw.type as AuthType)
      : 'none';

  return {
    id:
      typeof raw.id === 'string' && raw.id
        ? raw.id
        : `col-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Imported Request',
    method,
    url: typeof raw.url === 'string' ? raw.url : '',
    params: sanitizeKeyValueList(raw.params),
    headers: sanitizeKeyValueList(raw.headers),
    auth: {
      type: authType,
      bearerToken: typeof authRaw.bearerToken === 'string' ? authRaw.bearerToken : '',
      basicUser: typeof authRaw.basicUser === 'string' ? authRaw.basicUser : '',
      basicPass: typeof authRaw.basicPass === 'string' ? authRaw.basicPass : '',
      apiKeyName:
        typeof authRaw.apiKeyName === 'string' && authRaw.apiKeyName
          ? authRaw.apiKeyName
          : 'X-API-Key',
      apiKeyValue: typeof authRaw.apiKeyValue === 'string' ? authRaw.apiKeyValue : '',
      apiKeyIn: authRaw.apiKeyIn === 'query' ? 'query' : 'header',
    },
    bodyType,
    body: typeof raw.body === 'string' ? raw.body : '',
    formFields: (() => {
      const fields = sanitizeKeyValueList(raw.formFields);
      // Collection imports with bodyType "form" may carry only the encoded
      // body and leave formFields empty. Derive editable rows from the body so
      // the request keeps its payload when re-sent.
      if (
        bodyType === 'form' &&
        fields.length === 0 &&
        typeof raw.body === 'string' &&
        raw.body.trim()
      ) {
        return formFieldsFromBody(raw.body);
      }
      return fields;
    })(),
  };
}
