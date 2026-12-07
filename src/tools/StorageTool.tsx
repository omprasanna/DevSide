import { useMemo, useState } from 'react';
import {
  Database,
  RefreshCw,
  Plus,
  Trash2,
  Search,
  Download,
  Braces,
  AlertTriangle,
  Check,
  Info,
} from 'lucide-react';
import {
  buildCookieAssignment,
  cookieDomainCandidates,
  cookiePathCandidates,
  parseDocumentCookies,
  type PageStorageSnapshot,
  type StorageEntry,
  type StorageKind,
} from '../utils/storageInspector';
import { validateJson } from '../utils/json';
import { formatBytes } from '../utils/screenshot';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import { CopyButton } from '../components/CopyButton';

interface StorageToolProps {
  onOpenInJson: (jsonText: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

function hostnameFromOrigin(origin: string): string {
  try {
    return new URL(origin).hostname;
  } catch {
    return '';
  }
}

export function StorageTool({ onOpenInJson, onToast }: StorageToolProps) {
  const [snapshot, setSnapshot] = useState<PageStorageSnapshot | null>(null);
  const [snapshotTabId, setSnapshotTabId] = useState<number | null>(null);
  const [kind, setKind] = useState<StorageKind>('local');
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [adding, setAdding] = useState(false);
  const [newKey, setNewKey] = useState('');
  const [newVal, setNewVal] = useState('');
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editingVal, setEditingVal] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const fetchStorage = (permPromise: Promise<boolean>, preferredTabId?: number) => {
    setError(null);
    setLoading(true);
    setConfirmClear(false);

    void (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          setError('Site access permission is required to inspect active tab storage.');
          return;
        }
        const api = getExtensionApi();
        let tabId: number | undefined = preferredTabId;
        let tabUrl: string | undefined;
        if (tabId === undefined) {
          const active = await getActiveTab();
          tabId = active?.id;
          tabUrl = active?.url;
        }
        if (!api || tabId === undefined) {
          setError('No active webpage tab found.');
          return;
        }
        if (tabUrl !== undefined && isRestrictedUrl(tabUrl)) {
          setError('Cannot inspect storage on restricted browser pages.');
          return;
        }

        const [{ result }] = await api.scripting.executeScript({
          target: { tabId },
          func: () => {
            const readStore = (store: Storage) => {
              const out: Array<{ key: string; value: string; sizeBytes: number }> = [];
              for (let i = 0; i < store.length; i++) {
                const k = store.key(i);
                if (k === null) continue;
                const v = store.getItem(k) ?? '';
                out.push({ key: k, value: v, sizeBytes: k.length + v.length });
              }
              return out.sort((a, b) => a.key.localeCompare(b.key));
            };
            return {
              origin: window.location.origin,
              pathname: window.location.pathname,
              local: readStore(window.localStorage),
              session: readStore(window.sessionStorage),
              cookieHeader: document.cookie || '',
            };
          },
        });

        if (!result) throw new Error('Unable to read tab storage.');
        setSnapshotTabId(tabId);
        setSnapshot({
          origin: result.origin,
          pathname: result.pathname,
          local: result.local,
          session: result.session,
          cookies: parseDocumentCookies(result.cookieHeader),
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to read tab storage.');
      } finally {
        setLoading(false);
      }
    })();
  };

  const handleLoadClick = () => {
    if (!isExtensionContext()) {
      setError('Page Storage Inspector requires running inside Chrome, Edge, or Firefox.');
      return;
    }
    fetchStorage(requestAllUrlsPermissionSync());
  };

  const mutateEntry = async (action: 'set' | 'remove' | 'clear', key?: string, value?: string) => {
    const api = getExtensionApi();
    if (!api || !snapshot) return;
    // `document.cookie` does not expose path/domain, so setting a cookie that
    // already exists would silently move it to `path=/`. Treat that as an edit
    // and require an explicit delete first.
    if (
      kind === 'cookies' &&
      action === 'set' &&
      key !== undefined &&
      snapshot.cookies.some((cookie) => cookie.key === key)
    ) {
      onToast(
        'Cookie scope (path/domain) cannot be determined; delete the cookie before adding it again.',
        'info',
      );
      return;
    }
    // Mutate the tab the snapshot was taken from, not whichever tab is active
    // now (the user may have switched tabs since loading the snapshot).
    const tabId = snapshotTabId ?? (await getActiveTab())?.id;
    if (tabId === undefined) return;
    try {
      const cookieAssign = key ? buildCookieAssignment(key, value ?? '') : '';
      const cookiePaths = cookiePathCandidates(snapshot.pathname);
      const cookieDomains = cookieDomainCandidates(hostnameFromOrigin(snapshot.origin));
      const [{ result }] = await api.scripting.executeScript({
        target: { tabId },
        args: [
          kind,
          action,
          key ?? '',
          value ?? '',
          cookieAssign,
          snapshot.origin,
          cookiePaths,
          cookieDomains,
        ],
        func: (
          storeKind: StorageKind,
          op: 'set' | 'remove' | 'clear',
          k: string,
          v: string,
          cSet: string,
          expectedOrigin: string,
          cPaths: string[],
          cDomains: string[],
        ) => {
          // The tab may have navigated since the snapshot was read; refuse to
          // touch storage on a different origin.
          if (window.location.origin !== expectedOrigin) {
            return 'origin-mismatch';
          }
          const expire = (name: string, path: string, domain: string) => {
            const domainAttr = domain ? `; domain=${domain}` : '';
            document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=${path}${domainAttr}`;
          };
          if (storeKind === 'cookies') {
            if (op === 'set') {
              // Remove any existing cookie with this name across all plausible
              // scopes first, so editing a path/domain-scoped cookie does not
              // leave the original intact and create a duplicate.
              for (const path of cPaths) {
                for (const domain of cDomains) expire(k, path, domain);
              }
              document.cookie = cSet;
            } else if (op === 'remove') {
              for (const path of cPaths) {
                for (const domain of cDomains) expire(k, path, domain);
              }
            } else if (op === 'clear') {
              // `document.cookie` hides each cookie's path/domain, so expire
              // every visible name across all plausible combinations.
              for (const part of document.cookie.split(';')) {
                const name = part.split('=')[0]?.trim();
                if (!name) continue;
                for (const path of cPaths) {
                  for (const domain of cDomains) expire(name, path, domain);
                }
              }
            }
            return 'ok';
          }
          const target = storeKind === 'local' ? window.localStorage : window.sessionStorage;
          if (op === 'set') target.setItem(k, v);
          else if (op === 'remove') target.removeItem(k);
          else if (op === 'clear') target.clear();
          return 'ok';
        },
      });
      if (result === 'origin-mismatch') {
        setError(
          'This tab has navigated to a different origin. Refresh the storage snapshot before editing.',
        );
        return;
      }
      onToast(
        action === 'clear'
          ? `Cleared ${kind} storage`
          : action === 'remove'
            ? `Deleted "${key}"`
            : `Saved "${key}"`,
      );
      // Reload the same tab's snapshot silently
      fetchStorage(Promise.resolve(true), tabId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Storage update failed.');
    }
  };

  const entries: StorageEntry[] = useMemo(() => {
    if (!snapshot) return [];
    const list = snapshot[kind];
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) => item.key.toLowerCase().includes(q) || item.value.toLowerCase().includes(q),
    );
  }, [snapshot, kind, query]);

  const handleExport = () => {
    if (!snapshot) return;
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'devside-storage-snapshot.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Exported storage JSON');
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleLoadClick}
          disabled={loading}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-cyan-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-cyan-500 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          {snapshot ? 'Refresh Tab Storage' : 'Read Active Tab Storage'}
        </button>
        {snapshot && (
          <button
            type="button"
            onClick={handleExport}
            title="Export JSON snapshot"
            className="rounded-lg border border-slate-300 bg-white p-1.5 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {error && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {snapshot ? (
        <>
          <div className="truncate font-mono text-[10px] text-slate-500">{snapshot.origin}</div>

          {/* Sub-tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
            {(
              [
                ['local', `Local (${snapshot.local.length})`],
                ['session', `Session (${snapshot.session.length})`],
                ['cookies', `Cookies (${snapshot.cookies.length})`],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setKind(id);
                  setConfirmClear(false);
                }}
                className={`rounded-md py-1 text-[11px] font-semibold ${
                  kind === id
                    ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {kind === 'cookies' && (
            <div className="flex items-start gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2 py-1.5 text-[10px] text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              <Info className="mt-0.5 h-3 w-3 shrink-0" />
              <span>Shows JavaScript-accessible cookies (`document.cookie`). `HttpOnly` cookies are protected by the browser. Cookie path/domain scope is not exposed, so editing an existing cookie is disabled; delete and re-add it to change its value.</span>
            </div>
          )}

          {/* Search + Add + Clear */}
          <div className="flex items-center gap-1.5">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter keys or values…"
                className="w-full rounded-lg border border-slate-300 bg-white py-1 pl-7 pr-2 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>
            <button
              type="button"
              onClick={() => setAdding((v) => !v)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-2 py-1 text-xs font-medium text-cyan-700 dark:text-cyan-300"
            >
              <Plus className="h-3.5 w-3.5" /> Add
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirmClear) {
                  setConfirmClear(false);
                  void mutateEntry('clear');
                } else {
                  setConfirmClear(true);
                }
              }}
              className={`shrink-0 rounded-lg border px-2 py-1 text-xs font-medium ${
                confirmClear
                  ? 'border-rose-500 bg-rose-600 text-white'
                  : 'border-slate-300 bg-white text-slate-600 hover:text-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {confirmClear ? 'Confirm?' : 'Clear'}
            </button>
          </div>

          {adding && (
            <div className="flex flex-col gap-1.5 rounded-lg border border-cyan-500/40 bg-cyan-500/5 p-2">
              <input
                type="text"
                value={newKey}
                onChange={(e) => setNewKey(e.target.value)}
                placeholder="Key name"
                className="rounded border border-slate-300 bg-white px-2 py-1 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <textarea
                value={newVal}
                onChange={(e) => setNewVal(e.target.value)}
                rows={2}
                placeholder="Value"
                className="rounded border border-slate-300 bg-white p-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
              />
              <div className="flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setAdding(false)}
                  className="rounded px-2 py-0.5 text-xs text-slate-500"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!newKey.trim()) return;
                    void mutateEntry('set', newKey.trim(), newVal);
                    setNewKey('');
                    setNewVal('');
                    setAdding(false);
                  }}
                  className="rounded bg-cyan-600 px-2.5 py-0.5 text-xs font-semibold text-white"
                >
                  Save
                </button>
              </div>
            </div>
          )}

          {/* Entries List */}
          <div className="flex flex-col gap-1.5">
            {entries.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 p-4 text-center text-xs text-slate-500 dark:border-slate-700">
                No entries found in {kind} storage.
              </p>
            ) : (
              entries.map((entry) => {
                const isJson =
                  (entry.value.startsWith('{') || entry.value.startsWith('[')) &&
                  validateJson(entry.value).valid;
                const isEditing = editingKey === entry.key;

                return (
                  <div
                    key={entry.key}
                    className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="min-w-0 flex-1 truncate font-mono text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                        {entry.key}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] text-slate-400">
                        {formatBytes(entry.sizeBytes)}
                      </span>
                      {isJson && (
                        <button
                          type="button"
                          onClick={() => onOpenInJson(entry.value)}
                          title="Open in JSON Tool"
                          className="rounded p-1 text-cyan-600 hover:bg-cyan-500/10 dark:text-cyan-400"
                        >
                          <Braces className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <CopyButton text={entry.value} compact onCopied={onToast} />
                      <button
                        type="button"
                        onClick={() => void mutateEntry('remove', entry.key)}
                        title="Delete key"
                        className="rounded p-1 text-slate-400 hover:text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    {isEditing ? (
                      <div className="mt-1.5 flex flex-col gap-1">
                        <textarea
                          value={editingVal}
                          onChange={(e) => setEditingVal(e.target.value)}
                          rows={3}
                          className="dev-scroll w-full rounded border border-cyan-500 bg-slate-50 p-1.5 font-mono text-[11px] dark:bg-slate-950"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingKey(null)}
                            className="rounded px-2 py-0.5 text-[11px] text-slate-500"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              void mutateEntry('set', entry.key, editingVal);
                              setEditingKey(null);
                            }}
                            className="inline-flex items-center gap-1 rounded bg-cyan-600 px-2 py-0.5 text-[11px] font-semibold text-white"
                          >
                            <Check className="h-3 w-3" /> Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          if (kind === 'cookies') {
                            onToast(
                              'Cookie scope (path/domain) cannot be determined; delete and re-add the cookie to change its value.',
                              'info',
                            );
                            return;
                          }
                          setEditingKey(entry.key);
                          setEditingVal(entry.value);
                        }}
                        title="Click to edit value"
                        className="mt-1 block w-full truncate text-left font-mono text-[11px] text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                      >
                        {entry.value || <em className="text-slate-400">(empty)</em>}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/50 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
          <Database className="mx-auto mb-1.5 h-5 w-5 text-cyan-500" />
          Inspect, search, edit, export, and clear <strong>localStorage</strong>,{' '}
          <strong>sessionStorage</strong>, and <strong>cookies</strong> on the active tab.
        </div>
      )}
    </div>
  );
}
