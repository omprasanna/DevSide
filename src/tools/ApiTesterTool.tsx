import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Square,
  Plus,
  Trash2,
  Bookmark,
  History,
  Terminal,
  Braces,
  KeyRound,
  ShieldCheck,
  Download,
  Upload,
} from 'lucide-react';
import {
  createDefaultApiRequest,
  formFieldsFromBody,
  prepareFetchRequest,
  sanitizeApiRequest,
  type ApiRequestConfig,
  type AuthType,
  type BodyType,
} from '../utils/apiTester';
import {
  parseCurlCommand,
  toCurlCommand,
  toFetchSnippet,
  type HttpMethod,
  type KeyValueItem,
} from '../utils/curl';
import { formatJson, validateJson } from '../utils/json';
import { formatBytes } from '../utils/screenshot';
import { usePersistentState } from '../hooks/usePersistentState';
import { hasAllUrlsPermission, isExtensionContext, requestAllUrlsPermissionSync } from '../extension/browserApi';
import { CopyButton } from '../components/CopyButton';

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

interface ApiResponseState {
  status: number;
  statusText: string;
  elapsedMs: number;
  sizeBytes: number;
  headers: Array<[string, string]>;
  body: string;
  contentType: string;
}

interface ApiHistoryEntry {
  id: string;
  timestamp: number;
  status: number;
  elapsedMs: number;
  request: ApiRequestConfig;
}

interface ApiTesterToolProps {
  externalCurlText: string | null;
  onConsumeExternalCurl: () => void;
  onOpenInJson: (jsonText: string) => void;
  onOpenInJwt: (token: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

function KeyValueEditor({
  rows,
  onChange,
  keyPlaceholder,
  valPlaceholder,
}: {
  rows: KeyValueItem[];
  onChange: (next: KeyValueItem[]) => void;
  keyPlaceholder: string;
  valPlaceholder: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((row, idx) => (
        <div key={row.id} className="flex min-w-0 items-center gap-1">
          <input
            type="checkbox"
            checked={row.enabled}
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, enabled: e.target.checked } : r)))
            }
            className="shrink-0 accent-cyan-500"
          />
          <input
            type="text"
            value={row.key}
            placeholder={keyPlaceholder}
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, key: e.target.value } : r)))
            }
            className="w-[40%] min-w-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <input
            type="text"
            value={row.value}
            placeholder={valPlaceholder}
            onChange={(e) =>
              onChange(rows.map((r, i) => (i === idx ? { ...r, value: e.target.value } : r)))
            }
            className="min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <button
            type="button"
            onClick={() => onChange(rows.filter((_, i) => i !== idx))}
            className="shrink-0 rounded p-1 text-slate-400 hover:text-rose-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={() =>
          onChange([
            ...rows,
            { id: `kv-${Date.now()}-${rows.length}`, key: '', value: '', enabled: true },
          ])
        }
        className="inline-flex w-fit items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
      >
        <Plus className="h-3 w-3" /> Add Row
      </button>
    </div>
  );
}

export function ApiTesterTool({
  externalCurlText,
  onConsumeExternalCurl,
  onOpenInJson,
  onOpenInJwt,
  onToast,
}: ApiTesterToolProps) {
  const [req, setReq] = usePersistentState<ApiRequestConfig>(
    'apiCurrentRequest',
    createDefaultApiRequest(),
    250,
  );
  const [history, setHistory] = usePersistentState<ApiHistoryEntry[]>('apiHistory', [], 200);
  const [collections, setCollections] = usePersistentState<ApiRequestConfig[]>(
    'apiCollections',
    [],
    200,
  );

  const [reqTab, setReqTab] = useState<'params' | 'headers' | 'auth' | 'body' | 'saved'>('params');
  const [resTab, setResTab] = useState<'body' | 'headers' | 'code'>('body');
  const [prettyBody, setPrettyBody] = useState(true);
  const [showCurlImport, setShowCurlImport] = useState(false);
  const [curlDraft, setCurlDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [response, setResponse] = useState<ApiResponseState | null>(null);
  const [reqError, setReqError] = useState<string | null>(null);
  const [corsHint, setCorsHint] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const applyCurlString = (raw: string) => {
    const parsed = parseCurlCommand(raw);
    if (!parsed.ok) {
      onToast(parsed.error, 'error');
      return;
    }
    setReq((prev) => ({
      ...prev,
      method: parsed.request.method,
      url: parsed.request.url,
      headers: parsed.request.headers,
      body: parsed.request.body,
      bodyType: parsed.request.bodyType,
      // Form requests are serialized from `formFields`, so split an imported
      // x-www-form-urlencoded body into editable rows instead of dropping it.
      formFields:
        parsed.request.bodyType === 'form'
          ? formFieldsFromBody(parsed.request.body)
          : prev.formFields,
    }));
    setShowCurlImport(false);
    setCurlDraft('');
    onToast(`Imported ${parsed.request.method} request from cURL`, 'info');
  };

  useEffect(() => {
    if (externalCurlText) {
      applyCurlString(externalCurlText);
      onConsumeExternalCurl();
    }
  }, [externalCurlText]);

  const preparedResult = useMemo(() => prepareFetchRequest(req), [req]);

  const handleSend = async () => {
    setReqError(null);
    setCorsHint(false);

    if (!preparedResult.ok) {
      setReqError(preparedResult.error);
      return;
    }

    const { url, method, headers, body } = preparedResult.prepared;
    const controller = new AbortController();
    abortRef.current = controller;
    setSending(true);
    const start = performance.now();

    try {
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal,
      });
      const text = await res.text();
      const elapsedMs = Math.round(performance.now() - start);
      const sizeBytes = new TextEncoder().encode(text).length;
      const resHeaders: Array<[string, string]> = [];
      res.headers.forEach((v, k) => resHeaders.push([k, v]));

      setResponse({
        status: res.status,
        statusText: res.statusText || '',
        elapsedMs,
        sizeBytes,
        headers: resHeaders,
        body: text,
        contentType: res.headers.get('content-type') ?? '',
      });

      setHistory((prev) =>
        [
          {
            id: `hist-${Date.now()}`,
            timestamp: Date.now(),
            status: res.status,
            elapsedMs,
            request: req,
          },
          ...prev,
        ].slice(0, 25),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onToast('Request cancelled', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Network request failed.';
        setReqError(msg);
        if (isExtensionContext() && !(await hasAllUrlsPermission())) {
          setCorsHint(true);
        }
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleUnlockCors = () => {
    const permPromise = requestAllUrlsPermissionSync();
    void (async () => {
      const granted = await permPromise;
      if (granted) {
        setCorsHint(false);
        onToast('Cross-origin access unlocked — retry your request');
      } else {
        onToast('Site access declined', 'error');
      }
    })();
  };

  const handleSaveToCollection = () => {
    const name = window.prompt('Save request as:', req.name || `${req.method} ${req.url.slice(0, 28)}`);
    if (!name || !name.trim()) return;
    const savedItem: ApiRequestConfig = { ...req, id: `col-${Date.now()}`, name: name.trim() };
    setCollections((prev) => [savedItem, ...prev]);
    onToast(`Saved "${name.trim()}"`);
  };

  const handleExportCollections = () => {
    const blob = new Blob([JSON.stringify(collections, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'devside-api-collection.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Exported collections JSON');
  };

  const formattedResponseBody = useMemo(() => {
    if (!response) return '';
    if (!prettyBody) return response.body;
    const res = formatJson(response.body, 2);
    return res.output ?? response.body;
  }, [response, prettyBody]);

  const isResponseJson = useMemo(
    () => Boolean(response && validateJson(response.body).valid),
    [response],
  );

  const statusColor = (status: number) =>
    status >= 200 && status < 300
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
      : status >= 300 && status < 400
        ? 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300'
        : status >= 400 && status < 500
          ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          : 'bg-rose-500/15 text-rose-700 dark:text-rose-300';

  return (
    <div className="flex flex-col gap-2.5">
      {/* URL + Method + Send Row */}
      <div className="flex min-w-0 items-center gap-1">
        <select
          aria-label="HTTP Method"
          value={req.method}
          onChange={(e) => setReq((r) => ({ ...r, method: e.target.value as HttpMethod }))}
          className="shrink-0 rounded-lg border border-slate-300 bg-white px-1.5 py-1.5 font-mono text-xs font-bold text-cyan-700 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-cyan-300"
        >
          {METHODS.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <input
          type="text"
          value={req.url}
          onChange={(e) => setReq((r) => ({ ...r, url: e.target.value }))}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !sending) void handleSend();
          }}
          placeholder="https://api.example.com/v1/..."
          className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />

        {sending ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
          >
            <Square className="h-3 w-3" /> Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleSend()}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500"
          >
            <Send className="h-3 w-3" /> Send
          </button>
        )}
      </div>

      {/* Quick Utility Actions */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setShowCurlImport((v) => !v)}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Terminal className="h-3 w-3" /> Import cURL
        </button>
        <button
          type="button"
          onClick={handleSaveToCollection}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Bookmark className="h-3 w-3" /> Save
        </button>
      </div>

      {showCurlImport && (
        <div className="flex flex-col gap-1.5 rounded-xl border border-cyan-500/40 bg-cyan-500/5 p-2">
          <textarea
            value={curlDraft}
            onChange={(e) => setCurlDraft(e.target.value)}
            rows={3}
            placeholder="Paste curl -X POST 'https://...' -H '...' -d '{...}'"
            className="dev-scroll w-full rounded border border-slate-300 bg-white p-2 font-mono text-[11px] text-slate-900 outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowCurlImport(false)}
              className="rounded px-2 py-1 text-[11px] text-slate-500"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => applyCurlString(curlDraft)}
              className="rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white"
            >
              Parse cURL
            </button>
          </div>
        </div>
      )}

      {/* Request Sub-tabs */}
      <div className="grid grid-cols-5 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
        {(
          [
            ['params', `Params`],
            ['headers', `Headers`],
            ['auth', `Auth`],
            ['body', `Body`],
            ['saved', `Saved`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setReqTab(id)}
            className={`rounded-md py-1 text-[11px] font-semibold transition-colors ${
              reqTab === id
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Request Config Panel */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        {reqTab === 'params' && (
          <KeyValueEditor
            rows={req.params}
            onChange={(params) => setReq((r) => ({ ...r, params }))}
            keyPlaceholder="param"
            valPlaceholder="value"
          />
        )}

        {reqTab === 'headers' && (
          <KeyValueEditor
            rows={req.headers}
            onChange={(headers) => setReq((r) => ({ ...r, headers }))}
            keyPlaceholder="Header-Name"
            valPlaceholder="value"
          />
        )}

        {reqTab === 'auth' && (
          <div className="flex flex-col gap-2">
            <select
              value={req.auth.type}
              onChange={(e) =>
                setReq((r) => ({ ...r, auth: { ...r.auth, type: e.target.value as AuthType } }))
              }
              className="rounded-md border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              <option value="none">No Auth</option>
              <option value="bearer">Bearer Token</option>
              <option value="basic">Basic Auth</option>
              <option value="apikey">API Key</option>
            </select>

            {req.auth.type === 'bearer' && (
              <div className="flex flex-col gap-1.5">
                <input
                  type="text"
                  value={req.auth.bearerToken}
                  onChange={(e) =>
                    setReq((r) => ({ ...r, auth: { ...r.auth, bearerToken: e.target.value } }))
                  }
                  placeholder="eyJhbGciOi..."
                  className="w-full rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                {req.auth.bearerToken.trim() && (
                  <button
                    type="button"
                    onClick={() => onOpenInJwt(req.auth.bearerToken)}
                    className="inline-flex w-fit items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-700 dark:text-cyan-300"
                  >
                    <KeyRound className="h-3 w-3" /> Decode in JWT Tool
                  </button>
                )}
              </div>
            )}

            {req.auth.type === 'basic' && (
              <div className="grid grid-cols-2 gap-1.5">
                <input
                  type="text"
                  value={req.auth.basicUser}
                  onChange={(e) =>
                    setReq((r) => ({ ...r, auth: { ...r.auth, basicUser: e.target.value } }))
                  }
                  placeholder="Username"
                  className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
                <input
                  type="password"
                  value={req.auth.basicPass}
                  onChange={(e) =>
                    setReq((r) => ({ ...r, auth: { ...r.auth, basicPass: e.target.value } }))
                  }
                  placeholder="Password"
                  className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}

            {req.auth.type === 'apikey' && (
              <div className="flex flex-col gap-1.5">
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={req.auth.apiKeyName}
                    onChange={(e) =>
                      setReq((r) => ({ ...r, auth: { ...r.auth, apiKeyName: e.target.value } }))
                    }
                    placeholder="X-API-Key"
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                  />
                  <select
                    value={req.auth.apiKeyIn}
                    onChange={(e) =>
                      setReq((r) => ({
                        ...r,
                        auth: { ...r.auth, apiKeyIn: e.target.value as 'header' | 'query' },
                      }))
                    }
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-950"
                  >
                    <option value="header">In Header</option>
                    <option value="query">In Query</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={req.auth.apiKeyValue}
                  onChange={(e) =>
                    setReq((r) => ({ ...r, auth: { ...r.auth, apiKeyValue: e.target.value } }))
                  }
                  placeholder="API Key value"
                  className="rounded border border-slate-300 bg-slate-50 px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
                />
              </div>
            )}
          </div>
        )}

        {reqTab === 'body' && (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                {(['none', 'json', 'form', 'raw'] as BodyType[]).map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => setReq((r) => ({ ...r, bodyType: bt }))}
                    className={`rounded px-2 py-0.5 text-[11px] font-medium uppercase ${
                      req.bodyType === bt
                        ? 'bg-cyan-600 text-white'
                        : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {bt}
                  </button>
                ))}
              </div>
              {req.bodyType === 'json' && req.body.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const fmt = formatJson(req.body, 2);
                    if (fmt.output) setReq((r) => ({ ...r, body: fmt.output! }));
                    else onToast(fmt.validation.error ?? 'Invalid JSON', 'error');
                  }}
                  className="text-[11px] font-medium text-cyan-600 hover:underline dark:text-cyan-400"
                >
                  Format JSON
                </button>
              )}
            </div>

            {req.bodyType === 'form' ? (
              <KeyValueEditor
                rows={req.formFields}
                onChange={(formFields) =>
                  setReq((r) => ({
                    ...r,
                    formFields,
                    // Form bodies are serialized from these rows. Drop the
                    // imported raw body so removed/disabled rows cannot be
                    // resurrected by the fallback path in prepareFetchRequest.
                    body: '',
                  }))
                }
                keyPlaceholder="field"
                valPlaceholder="value"
              />
            ) : req.bodyType !== 'none' ? (
              <textarea
                value={req.body}
                onChange={(e) => setReq((r) => ({ ...r, body: e.target.value }))}
                rows={5}
                spellCheck={false}
                placeholder={req.bodyType === 'json' ? '{\n  "key": "value"\n}' : 'Raw request body…'}
                className="dev-scroll w-full rounded-lg border border-slate-300 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            ) : (
              <p className="text-[11px] text-slate-500">No body will be sent with this request.</p>
            )}
          </div>
        )}

        {reqTab === 'saved' && (
          <div className="flex flex-col gap-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <Bookmark className="h-3 w-3 text-cyan-500" /> Saved ({collections.length})
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={handleExportCollections}
                    disabled={collections.length === 0}
                    title="Export JSON"
                    className="rounded p-1 text-slate-500 hover:text-cyan-500 disabled:opacity-40"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <label title="Import JSON" className="cursor-pointer rounded p-1 text-slate-500 hover:text-cyan-500">
                    <Upload className="h-3.5 w-3.5" />
                    <input
                      type="file"
                      accept="application/json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (!f) return;
                        void f.text().then((txt) => {
                          try {
                            const parsed: unknown = JSON.parse(txt);
                            if (!Array.isArray(parsed)) {
                              onToast('Collection must be a JSON array', 'error');
                              return;
                            }
                            const now = Date.now();
                            const imported = parsed
                              .map((item, idx) => {
                                const clean = sanitizeApiRequest(item);
                                return clean ? { ...clean, id: `col-${now}-${idx}` } : null;
                              })
                              .filter((item): item is ApiRequestConfig => item !== null);
                            if (imported.length === 0) {
                              onToast('No valid requests found in collection', 'error');
                              return;
                            }
                            setCollections((prev) => [...imported, ...prev]);
                            onToast(`Imported ${imported.length} request(s)`);
                          } catch {
                            onToast('Invalid collection JSON', 'error');
                          }
                        });
                      }}
                    />
                  </label>
                </div>
              </div>
              {collections.length === 0 ? (
                <p className="text-[11px] text-slate-500">Click Save above to bookmark requests.</p>
              ) : (
                <div className="dev-scroll flex max-h-32 flex-col gap-1 overflow-y-auto">
                  {collections.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-1 rounded border border-slate-200 px-2 py-1 text-[11px] dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setReq(item);
                          onToast(`Loaded "${item.name}"`, 'info');
                        }}
                        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                      >
                        <span className="shrink-0 font-mono text-[10px] font-bold text-cyan-600 dark:text-cyan-400">
                          {item.method}
                        </span>
                        <span className="truncate">{item.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCollections((prev) => prev.filter((c) => c.id !== item.id))}
                        className="text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="mb-1 flex items-center justify-between">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <History className="h-3 w-3 text-slate-400" /> History ({history.length})
                </span>
                {history.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setHistory([])}
                    className="text-[10px] text-rose-500 hover:underline"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="dev-scroll flex max-h-32 flex-col gap-1 overflow-y-auto">
                {history.length === 0 ? (
                  <p className="text-[11px] text-slate-500">Recent requests appear here.</p>
                ) : (
                  history.map((h) => (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => setReq(h.request)}
                      className="flex items-center justify-between gap-1.5 rounded border border-slate-200 px-2 py-1 text-left text-[11px] hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <span className="shrink-0 font-mono text-[10px] font-bold text-cyan-600 dark:text-cyan-400">
                        {h.request.method}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-600 dark:text-slate-300">
                        {h.request.url}
                      </span>
                      <span className={`shrink-0 rounded px-1 font-mono text-[10px] font-semibold ${statusColor(h.status)}`}>
                        {h.status}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Request Error / CORS Unlock */}
      {reqError && (
        <div className="flex flex-col gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          <span>{reqError}</span>
          {corsHint && (
            <button
              type="button"
              onClick={handleUnlockCors}
              className="inline-flex w-fit items-center gap-1 rounded bg-cyan-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-cyan-500"
            >
              <ShieldCheck className="h-3.5 w-3.5" /> Unlock Cross-Origin (CORS) Access
            </button>
          )}
        </div>
      )}

      {/* Response Viewer */}
      {response && (
        <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-1.5 font-mono">
              <span className={`rounded px-1.5 py-0.5 font-bold ${statusColor(response.status)}`}>
                {response.status} {response.statusText}
              </span>
              <span className="text-slate-500">{response.elapsedMs} ms</span>
              <span className="text-slate-500">{formatBytes(response.sizeBytes)}</span>
            </div>

            <div className="flex items-center gap-1">
              {(['body', 'headers', 'code'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setResTab(t)}
                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                    resTab === t
                      ? 'bg-cyan-600 text-white'
                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {resTab === 'body' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  {isResponseJson && (
                    <>
                      <button
                        type="button"
                        onClick={() => setPrettyBody((p) => !p)}
                        className="rounded border border-slate-300 px-2 py-0.5 text-[10px] font-medium dark:border-slate-700"
                      >
                        {prettyBody ? 'Raw' : 'Pretty'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInJson(formattedResponseBody)}
                        className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-medium text-cyan-700 dark:text-cyan-300"
                      >
                        <Braces className="h-3 w-3" /> Open in JSON Tool
                      </button>
                    </>
                  )}
                </div>
                <CopyButton text={formattedResponseBody} compact onCopied={onToast} />
              </div>
              <pre className="dev-scroll max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px] text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100">
                {formattedResponseBody || <span className="italic text-slate-400">(empty body)</span>}
              </pre>
            </>
          )}

          {resTab === 'headers' && (
            <div className="dev-scroll max-h-52 overflow-y-auto font-mono text-[11px]">
              {response.headers.map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-2 border-b border-slate-100 py-1 last:border-none dark:border-slate-800"
                >
                  <span className="shrink-0 font-semibold text-cyan-700 dark:text-cyan-300">{k}</span>
                  <span className="min-w-0 break-all text-right text-slate-700 dark:text-slate-300">
                    {v}
                  </span>
                </div>
              ))}
            </div>
          )}

          {resTab === 'code' && preparedResult.ok && (
            <div className="flex flex-col gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                  <span>cURL</span>
                  <CopyButton text={toCurlCommand(preparedResult.prepared)} compact onCopied={onToast} />
                </div>
                <pre className="dev-scroll overflow-x-auto font-mono text-[10px] text-slate-800 dark:text-slate-200">
                  {toCurlCommand(preparedResult.prepared)}
                </pre>
              </div>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-950">
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase text-slate-500">
                  <span>JavaScript fetch()</span>
                  <CopyButton text={toFetchSnippet(preparedResult.prepared)} compact onCopied={onToast} />
                </div>
                <pre className="dev-scroll overflow-x-auto font-mono text-[10px] text-slate-800 dark:text-slate-200">
                  {toFetchSnippet(preparedResult.prepared)}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
