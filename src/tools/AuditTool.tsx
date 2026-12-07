import { useCallback, useEffect, useState } from 'react';
import {
  Gauge,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Crosshair,
  Download,
  Loader2,
  FileCode2,
} from 'lucide-react';
import {
  formatAuditHtml,
  formatAuditMarkdown,
  scorePageAudit,
  type AuditCategoryId,
  type AuditReport,
} from '../utils/audit';
import { formatBytes } from '../utils/screenshot';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import type { ExternalTrigger, RuntimeMessage } from '../extension/types';
import { CopyButton } from '../components/CopyButton';

interface AuditToolProps {
  externalRunTrigger: ExternalTrigger;
  onConsumeExternalRun: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

function ScoreRing({ label, score }: { label: string; score: number }) {
  const radius = 19;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - score / 100);
  const strokeColor =
    score >= 90 ? '#10b981' : score >= 50 ? '#f59e0b' : '#f43f5e';
  const textColor =
    score >= 90
      ? 'text-emerald-600 dark:text-emerald-400'
      : score >= 50
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-rose-600 dark:text-rose-400';

  return (
    <div className="flex flex-col items-center rounded-xl border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900">
      <div className="relative h-12 w-12">
        <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="4"
            className="text-slate-200 dark:text-slate-800"
          />
          <circle
            cx="24"
            cy="24"
            r={radius}
            fill="none"
            stroke={strokeColor}
            strokeWidth="4"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center font-mono text-xs font-bold ${textColor}`}
        >
          {score}
        </span>
      </div>
      <span className="mt-1 text-center text-[10px] font-semibold text-slate-600 dark:text-slate-300">
        {label}
      </span>
    </div>
  );
}

export function AuditTool({
  externalRunTrigger,
  onConsumeExternalRun,
  onToast,
}: AuditToolProps) {
  const [report, setReport] = useState<AuditReport | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'issues' | AuditCategoryId>('all');
  const [auditTabId, setAuditTabId] = useState<number | null>(null);

  useEffect(() => {
    const api = getExtensionApi();
    if (!api?.runtime?.onMessage) return;

    const listener = (message: RuntimeMessage) => {
      if (message?.type === 'DEVSIDE_AUDIT_SNAPSHOT') {
        const scored = scorePageAudit(message.payload);
        setReport(scored);
        setRunning(false);
        setError(null);
        onToast('Page audit complete');
      }
    };

    api.runtime.onMessage.addListener(listener);
    return () => api.runtime.onMessage.removeListener(listener);
  }, [onToast]);

  const runAuditWithPerm = useCallback((permPromise: Promise<boolean>) => {
    setError(null);
    setRunning(true);

    void (async () => {
      try {
        const granted = await permPromise;
        if (!granted) {
          setError('Site access permission is required to audit the active page.');
          setRunning(false);
          return;
        }
        const api = getExtensionApi();
        const tab = await getActiveTab();
        if (!api || tab?.id === undefined) {
          setError('No active webpage tab found.');
          setRunning(false);
          return;
        }
        if (isRestrictedUrl(tab.url)) {
          setError('Cannot audit internal browser or extension store pages.');
          setRunning(false);
          return;
        }
        setAuditTabId(tab.id);
        await api.scripting.executeScript({
          target: { tabId: tab.id },
          files: ['audit-collector.js'],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to run page audit.');
        setRunning(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (externalRunTrigger.nonce > 0) {
      // The palette click handler requested permission during the user
      // gesture; only request again as a fallback for other dispatchers.
      const permission = externalRunTrigger.permission;
      onConsumeExternalRun();
      if (!isExtensionContext()) {
        setError('Page Audit requires running inside Chrome, Edge, or Firefox.');
        return;
      }
      runAuditWithPerm(permission ?? requestAllUrlsPermissionSync());
    }
  }, [externalRunTrigger, onConsumeExternalRun, runAuditWithPerm]);

  const handleRunClick = () => {
    if (!isExtensionContext()) {
      setError('Page Audit requires running inside Chrome, Edge, or Firefox.');
      return;
    }
    runAuditWithPerm(requestAllUrlsPermissionSync());
  };

  const handleHighlightSelector = async (selector: string) => {
    const api = getExtensionApi();
    const tabId = auditTabId ?? (await getActiveTab())?.id;
    if (!api || tabId === undefined) return;
    try {
      await api.tabs.sendMessage(tabId, {
        type: 'DEVSIDE_HIGHLIGHT_SELECTOR',
        selector,
      } satisfies RuntimeMessage);
      onToast(`Highlighted ${selector}`, 'info');
    } catch {
      onToast('Re-run audit to highlight elements on the page', 'error');
    }
  };

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`Downloaded ${filename}`);
  };

  const visibleChecks = report
    ? report.checks.filter((c) => {
        if (filter === 'all') return true;
        if (filter === 'issues') return c.status !== 'pass';
        return c.category === filter;
      })
    : [];

  return (
    <div className="flex flex-col gap-3">
      {/* Action Header */}
      <button
        type="button"
        onClick={handleRunClick}
        disabled={running}
        className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-3 py-2 text-xs font-semibold text-white shadow-sm hover:bg-cyan-500 disabled:opacity-60"
      >
        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />}
        {running ? 'Auditing Active Page…' : report ? 'Re-Run Lighthouse Audit' : 'Run Lighthouse Page Audit'}
      </button>

      {error && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {report ? (
        <>
          {/* 4 Lighthouse Score Rings */}
          <div className="grid grid-cols-4 gap-1.5">
            <ScoreRing label="Perf" score={report.scores.performance} />
            <ScoreRing label="A11y" score={report.scores.accessibility} />
            <ScoreRing label="Best" score={report.scores['best-practices']} />
            <ScoreRing label="SEO" score={report.scores.seo} />
          </div>

          {/* Core Web Vitals Strip */}
          <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-slate-200 bg-white p-2 text-center font-mono text-[11px] dark:border-slate-800 dark:bg-slate-900">
            <div>
              <div className="text-[10px] text-slate-500">TTFB</div>
              <div className="font-semibold">
                {report.vitals.ttfbMs !== null ? `${Math.round(report.vitals.ttfbMs)}ms` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">FCP / LCP</div>
              <div className="font-semibold">
                {report.vitals.fcpMs !== null ? `${Math.round(report.vitals.fcpMs)}` : '—'}/
                {report.vitals.lcpMs !== null ? `${Math.round(report.vitals.lcpMs)}ms` : '—'}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">CLS · Size</div>
              <div className="font-semibold">
                {report.vitals.cls !== null ? report.vitals.cls.toFixed(2) : '—'} ·{' '}
                {formatBytes(report.vitals.totalTransferBytes)}
              </div>
            </div>
          </div>

          {/* Export Report Bar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <CopyButton
              text={formatAuditMarkdown(report)}
              label="Copy MD"
              onCopied={onToast}
            />
            <button
              type="button"
              onClick={() =>
                downloadFile(JSON.stringify(report, null, 2), 'devside-audit.json', 'application/json')
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
            <button
              type="button"
              onClick={() =>
                downloadFile(formatAuditHtml(report), 'devside-audit.html', 'text/html')
              }
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <FileCode2 className="h-3.5 w-3.5" /> HTML
            </button>
          </div>

          {/* Filter Pills */}
          <div className="flex flex-wrap gap-1">
            {(
              [
                ['all', 'All'],
                ['issues', 'Issues'],
                ['performance', 'Perf'],
                ['accessibility', 'A11y'],
                ['best-practices', 'Best'],
                ['seo', 'SEO'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                  filter === id
                    ? 'bg-cyan-600 text-white'
                    : 'border border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Audit Checks List */}
          <div className="flex flex-col gap-1.5">
            {visibleChecks.length === 0 ? (
              <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-center text-xs text-emerald-700 dark:text-emerald-300">
                No issues in this filter!
              </p>
            ) : (
              visibleChecks.map((check) => (
                <div
                  key={check.id}
                  className="rounded-lg border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-start gap-1.5">
                      {check.status === 'pass' ? (
                        <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                      ) : check.status === 'warn' ? (
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                      ) : (
                        <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500" />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {check.title}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-300">
                          {check.summary}
                        </div>
                        {check.detail && (
                          <div className="mt-0.5 text-[10px] text-slate-500">{check.detail}</div>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-bold text-slate-500">
                      {check.score}
                    </span>
                  </div>

                  {check.selectors && check.selectors.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1 border-t border-slate-100 pt-1.5 dark:border-slate-800">
                      {check.selectors.slice(0, 4).map((sel, i) => (
                        <button
                          key={`${sel}-${i}`}
                          type="button"
                          onClick={() => void handleHighlightSelector(sel)}
                          title={`Scroll & highlight ${sel}`}
                          className="inline-flex max-w-full items-center gap-1 rounded bg-rose-500/10 px-1.5 py-0.5 font-mono text-[10px] text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                        >
                          <Crosshair className="h-2.5 w-2.5 shrink-0" />
                          <span className="truncate">{sel}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </>
      ) : (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white/50 p-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-400">
          Audits <strong>Performance (CWV)</strong>, <strong>Accessibility (WCAG AA)</strong>,{' '}
          <strong>Best Practices</strong>, and <strong>SEO</strong> directly on the active tab—no
          debugging banner, works identically on Edge, Firefox, and Chrome.
        </div>
      )}
    </div>
  );
}
