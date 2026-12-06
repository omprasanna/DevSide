import { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Plus, Trash2, Link2 } from 'lucide-react';
import {
  parseUrlString,
  rebuildUrlString,
  SAMPLE_URL,
  type QueryParamRow,
} from '../utils/url';
import {
  getActiveTab,
  isExtensionContext,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import { CopyButton } from '../components/CopyButton';

interface UrlToolProps {
  value: string;
  onChange: (next: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function UrlTool({ value, onChange, onToast }: UrlToolProps) {
  const parsed = useMemo(() => parseUrlString(value), [value]);
  const [params, setParams] = useState<QueryParamRow[]>(parsed.params);
  const [tabError, setTabError] = useState<string | null>(null);
  const lastRebuiltRef = useRef<string | null>(null);

  useEffect(() => {
    // Consume the "this change came from our own param table" marker every time,
    // even when the value differs, so a later edit can never be wrongly skipped.
    const isSelfUpdate = lastRebuiltRef.current === value;
    lastRebuiltRef.current = null;
    if (isSelfUpdate) return;
    if (parsed.valid) {
      setParams(parsed.params);
    } else if (!value.trim()) {
      setParams([]);
    }
  }, [value, parsed]);

  const syncFromParams = (nextParams: QueryParamRow[]) => {
    setParams(nextParams);
    if (parsed.valid && parsed.protocol && parsed.host && parsed.pathname !== undefined) {
      const rebuilt = rebuildUrlString(
        {
          protocol: parsed.protocol,
          username: parsed.username,
          password: parsed.password,
          host: parsed.host,
          pathname: parsed.pathname,
          hash: parsed.hash ?? '',
        },
        nextParams,
      );
      lastRebuiltRef.current = rebuilt;
      onChange(rebuilt);
    }
  };

  const handleGrabActiveTabUrl = () => {
    setTabError(null);
    if (!isExtensionContext()) {
      setTabError('Grab Active Tab URL works inside Chrome, Edge, or Firefox.');
      return;
    }

    // Request optional host permission synchronously to keep user gesture alive
    const permPromise = requestAllUrlsPermissionSync();

    void (async () => {
      const granted = await permPromise;
      if (!granted) {
        setTabError('Site permission was declined. Grant access to read the active tab URL.');
        return;
      }
      const tab = await getActiveTab();
      if (!tab?.url) {
        setTabError('Active tab URL is unavailable (restricted browser page).');
        return;
      }
      onChange(tab.url);
      onToast('Loaded active tab URL', 'info');
    })();
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={handleGrabActiveTabUrl}
          className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-500"
        >
          <Globe className="h-3.5 w-3.5" />
          Grab Tab URL
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(SAMPLE_URL);
            onToast('Loaded sample URL', 'info');
          }}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <Link2 className="h-3.5 w-3.5" />
          Sample
        </button>
        <CopyButton text={value} label="Copy URL" onCopied={onToast} />
      </div>

      {tabError && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-700 dark:text-rose-300">
          {tabError}
        </div>
      )}

      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        rows={3}
        placeholder="https://example.com/api?key=value"
        className="dev-scroll w-full min-w-0 resize-y break-all rounded-lg border border-slate-300 bg-white p-2 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      {value.trim() && !parsed.valid && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          {parsed.error}
        </div>
      )}

      {parsed.valid && (
        <>
          {/* URL Parts */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Components
            </div>
            <div className="flex flex-col gap-1">
              {[
                { label: 'Origin', val: parsed.origin ?? '' },
                { label: 'Path', val: parsed.pathname ?? '/' },
                { label: 'Hash', val: parsed.hash || '(none)' },
              ].map((item) => (
                <div
                  key={item.label}
                  className="flex items-center justify-between gap-2 text-[11px]"
                >
                  <span className="shrink-0 font-semibold text-slate-500">{item.label}</span>
                  <span className="min-w-0 truncate font-mono text-slate-900 dark:text-slate-100">
                    {item.val}
                  </span>
                  <CopyButton
                    text={item.val === '(none)' ? '' : item.val}
                    compact
                    onCopied={onToast}
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Editable Query Parameters */}
          <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Query Params ({params.length})
              </span>
              <button
                type="button"
                onClick={() =>
                  syncFromParams([
                    ...params,
                    { id: `qp-${Date.now()}`, key: '', value: '', enabled: true },
                  ])
                }
                className="inline-flex items-center gap-1 rounded border border-cyan-500/40 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-medium text-cyan-700 hover:bg-cyan-500/20 dark:text-cyan-300"
              >
                <Plus className="h-3 w-3" /> Add
              </button>
            </div>

            {params.length === 0 ? (
              <p className="text-[11px] text-slate-500">No query parameters. Click Add to create one.</p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {params.map((row, idx) => (
                  <div key={row.id} className="flex min-w-0 items-center gap-1">
                    <input
                      type="checkbox"
                      checked={row.enabled}
                      onChange={(e) => {
                        const next = params.map((r, i) =>
                          i === idx ? { ...r, enabled: e.target.checked } : r,
                        );
                        syncFromParams(next);
                      }}
                      aria-label={`Toggle parameter ${row.key || idx + 1}`}
                      className="shrink-0 accent-cyan-500"
                    />
                    <input
                      type="text"
                      value={row.key}
                      placeholder="key"
                      onChange={(e) => {
                        const next = params.map((r, i) =>
                          i === idx ? { ...r, key: e.target.value } : r,
                        );
                        syncFromParams(next);
                      }}
                      className="w-[38%] min-w-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <input
                      type="text"
                      value={row.value}
                      placeholder="value"
                      onChange={(e) => {
                        const next = params.map((r, i) =>
                          i === idx ? { ...r, value: e.target.value } : r,
                        );
                        syncFromParams(next);
                      }}
                      className="min-w-0 flex-1 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                    <button
                      type="button"
                      onClick={() => syncFromParams(params.filter((_, i) => i !== idx))}
                      title="Remove parameter"
                      className="shrink-0 rounded p-1 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
