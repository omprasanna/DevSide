import { useCallback, useEffect, useState } from 'react';
import {
  Grid,
  AlertOctagon,
  Monitor,
  Ruler,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import {
  getActiveTab,
  getExtensionApi,
  isExtensionContext,
  isRestrictedUrl,
  requestAllUrlsPermissionSync,
} from '../extension/browserApi';
import type {
  LayoutDebuggerConfig,
  LayoutMetricsPayload,
  RuntimeMessage,
} from '../extension/types';

interface LayoutToolProps {
  externalOutlineToggleNonce: number;
  onConsumeExternalToggle: () => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const EMPTY_CONFIG: LayoutDebuggerConfig = {
  outlines: false,
  overflows: false,
  badge: false,
  ruler: false,
};

function twBp(w: number): string {
  if (w >= 1536) return '2xl';
  if (w >= 1280) return 'xl';
  if (w >= 1024) return 'lg';
  if (w >= 768) return 'md';
  if (w >= 640) return 'sm';
  return 'xs';
}

export function LayoutTool({
  externalOutlineToggleNonce,
  onConsumeExternalToggle,
  onToast,
}: LayoutToolProps) {
  const [config, setConfig] = useState<LayoutDebuggerConfig>(EMPTY_CONFIG);
  const [metrics, setMetrics] = useState<LayoutMetricsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const api = getExtensionApi();
    if (!api?.runtime?.onMessage) return;

    const listener = (message: RuntimeMessage) => {
      if (message?.type === 'DEVSIDE_LAYOUT_METRICS') {
        setMetrics(message.payload);
      } else if (message?.type === 'DEVSIDE_LAYOUT_RULER_STOPPED') {
        setConfig((c) => ({ ...c, ruler: false }));
      }
    };

    api.runtime.onMessage.addListener(listener);
    return () => api.runtime.onMessage.removeListener(listener);
  }, []);

  const pushConfigWithPerm = useCallback(
    (nextConfig: LayoutDebuggerConfig, permPromise: Promise<boolean>) => {
      setError(null);
      void (async () => {
        try {
          const granted = await permPromise;
          if (!granted) {
            setError('Site access permission is required to toggle page layout overlays.');
            return;
          }
          const api = getExtensionApi();
          const tab = await getActiveTab();
          if (!api || tab?.id === undefined) {
            setError('No active webpage tab found.');
            return;
          }
          if (isRestrictedUrl(tab.url)) {
            setError('Cannot debug layout on restricted browser pages.');
            return;
          }

          await api.scripting.executeScript({
            target: { tabId: tab.id },
            files: ['layout-debugger.js'],
          });
          await api.tabs.sendMessage(tab.id, {
            type: 'DEVSIDE_LAYOUT_STATE',
            config: nextConfig,
          } satisfies RuntimeMessage);
          setConfig(nextConfig);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Unable to apply layout debugger.');
        }
      })();
    },
    [],
  );

  const toggleOption = (key: keyof LayoutDebuggerConfig) => {
    if (!isExtensionContext()) {
      setError('Layout Debugger requires running inside Chrome, Edge, or Firefox.');
      return;
    }
    const next = { ...config, [key]: !config[key] };
    pushConfigWithPerm(next, requestAllUrlsPermissionSync());
  };

  useEffect(() => {
    if (externalOutlineToggleNonce > 0) {
      onConsumeExternalToggle();
      if (!isExtensionContext()) return;
      const next = { ...config, outlines: !config.outlines };
      pushConfigWithPerm(next, requestAllUrlsPermissionSync());
      onToast(next.outlines ? 'CSS Outlines enabled' : 'CSS Outlines disabled', 'info');
    }
  }, [externalOutlineToggleNonce, onConsumeExternalToggle, config, pushConfigWithPerm, onToast]);

  const handleResetAll = () => {
    if (!isExtensionContext()) return;
    pushConfigWithPerm(EMPTY_CONFIG, Promise.resolve(true));
    onToast('Cleared all page layout overlays', 'info');
  };

  const anyActive = config.outlines || config.overflows || config.badge || config.ruler;

  return (
    <div className="flex flex-col gap-3">
      {/* 4 Debugger Toggle Cards */}
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['outlines', 'CSS Outlines', 'Pesticide-style boxes', Grid],
            ['overflows', 'Overflow Finder', 'Highlight x-scroll bugs', AlertOctagon],
            ['badge', 'Viewport Badge', 'Live W×H & TW/BS', Monitor],
            ['ruler', 'Spacing Ruler', 'Measure px gap A ↔ B', Ruler],
          ] as const
        ).map(([key, title, desc, Icon]) => {
          const active = config[key];
          return (
            <button
              key={key}
              type="button"
              onClick={() => toggleOption(key)}
              aria-pressed={active}
              className={`flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors ${
                active
                  ? 'border-cyan-500 bg-cyan-500/15 text-cyan-900 dark:text-cyan-100'
                  : 'border-slate-200 bg-white text-slate-800 hover:border-cyan-500/60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
              }`}
            >
              <div className="flex w-full items-center justify-between">
                <Icon className={`h-4 w-4 ${active ? 'text-cyan-500' : 'text-slate-400'}`} />
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    active
                      ? 'bg-cyan-600 text-white'
                      : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {active ? 'ON' : 'OFF'}
                </span>
              </div>
              <div className="text-xs font-semibold">{title}</div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400">{desc}</div>
            </button>
          );
        })}
      </div>

      {anyActive && (
        <button
          type="button"
          onClick={handleResetAll}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset All Page Overlays
        </button>
      )}

      {config.ruler && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-800 dark:text-rose-200">
          <strong>Spacing Ruler Active:</strong> Click Element A on the page to pin it, then hover
          Element B to see exact pixel gaps (ΔX / ΔY). Press{' '}
          <kbd className="rounded bg-slate-800 px-1 text-white">Esc</kbd> to exit.
        </div>
      )}

      {error && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-700 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Live Viewport Metrics */}
      {metrics && (
        <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Active Viewport
          </div>
          <div className="grid grid-cols-3 gap-2 font-mono text-xs">
            <div className="rounded bg-slate-50 p-1.5 text-center dark:bg-slate-950">
              <div className="text-[10px] text-slate-500">Size</div>
              <div className="font-bold">
                {metrics.viewportWidth}×{metrics.viewportHeight}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-1.5 text-center dark:bg-slate-950">
              <div className="text-[10px] text-slate-500">Tailwind</div>
              <div className="font-bold text-cyan-600 dark:text-cyan-400">
                {twBp(metrics.viewportWidth)}
              </div>
            </div>
            <div className="rounded bg-slate-50 p-1.5 text-center dark:bg-slate-950">
              <div className="text-[10px] text-slate-500">DPR</div>
              <div className="font-bold">{metrics.dpr}x</div>
            </div>
          </div>

          {config.overflows && (
            <div className="mt-2.5 border-t border-slate-200 pt-2 dark:border-slate-800">
              <div className="mb-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Horizontal Overflow Culprits ({metrics.overflows.length})
              </div>
              {metrics.overflows.length === 0 ? (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  No elements overflow the viewport width!
                </p>
              ) : (
                <div className="dev-scroll flex max-h-36 flex-col gap-1 overflow-y-auto font-mono text-[10px]">
                  {metrics.overflows.map((item, idx) => (
                    <div
                      key={`${item.selector}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded bg-rose-500/10 px-2 py-1 text-rose-700 dark:text-rose-300"
                    >
                      <span className="truncate">{item.selector}</span>
                      <span className="shrink-0 font-bold">+{item.overflowPx}px</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="rounded-lg border border-slate-200 bg-white p-2 text-[10px] text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <div className="mb-1 font-semibold text-slate-700 dark:text-slate-300">Outline Color Key</div>
        <div className="flex flex-wrap gap-x-3 gap-y-1">
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-purple-500" />
            Landmarks
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />
            Interactive
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-500" />
            Media
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-cyan-400" />
            Blocks
          </span>
          <span>
            <span className="mr-1 inline-block h-2 w-2 rounded-full bg-rose-500" />
            Overflow
          </span>
        </div>
      </div>
    </div>
  );
}
