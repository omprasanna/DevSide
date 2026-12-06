import { useEffect, useMemo, useState } from 'react';
import { Clock, Play, Pause, CalendarClock } from 'lucide-react';
import { convertEpochInput, parseCronExpression } from '../utils/timestamp';
import { CopyButton } from '../components/CopyButton';

export interface TimestampState {
  epochInput: string;
  cronInput: string;
}

interface TimestampToolProps {
  state: TimestampState;
  onChange: (next: TimestampState) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const CRON_PRESETS = [
  { label: 'Every 5 min', expr: '*/5 * * * *' },
  { label: 'Hourly', expr: '0 * * * *' },
  { label: 'Daily 09:00', expr: '0 9 * * *' },
  { label: 'Weekdays 09:30', expr: '30 9 * * MON-FRI' },
  { label: 'Monthly 1st', expr: '0 0 1 * *' },
];

export function TimestampTool({ state, onChange, onToast }: TimestampToolProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [liveTicker, setLiveTicker] = useState(true);

  useEffect(() => {
    if (!liveTicker) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [liveTicker]);

  const epochResult = useMemo(
    () => convertEpochInput(state.epochInput, nowMs),
    [state.epochInput, nowMs],
  );
  const cronResult = useMemo(
    () => parseCronExpression(state.cronInput, new Date(nowMs), 5),
    [state.cronInput, nowMs],
  );

  const nowSec = Math.floor(nowMs / 1000);

  return (
    <div className="flex flex-col gap-3">
      {/* Live Current Epoch Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            <Clock className="h-3.5 w-3.5 text-cyan-500" /> Current Unix Time
          </span>
          <button
            type="button"
            onClick={() => setLiveTicker((v) => !v)}
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {liveTicker ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {liveTicker ? 'Pause' : 'Resume'}
          </button>
        </div>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          <span className="font-mono text-base font-bold text-cyan-700 dark:text-cyan-300">
            {nowSec}
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onChange({ ...state, epochInput: String(nowSec) })}
              className="rounded border border-slate-300 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Use Now
            </button>
            <CopyButton text={String(nowSec)} compact onCopied={onToast} />
          </div>
        </div>
      </div>

      {/* Epoch / ISO Converter */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <label className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-200">
          Epoch ↔ Date Converter
        </label>
        <input
          type="text"
          value={state.epochInput}
          onChange={(e) => onChange({ ...state, epochInput: e.target.value })}
          placeholder="e.g. 1730000000 or 2026-12-05T14:30:00Z"
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />

        {state.epochInput.trim() && !epochResult.valid && (
          <p className="mt-1.5 text-[11px] text-rose-600 dark:text-rose-400">{epochResult.error}</p>
        )}

        {epochResult.valid && (
          <div className="mt-2 flex flex-col gap-1.5">
            {[
              { label: 'Local', value: epochResult.local! },
              { label: 'UTC', value: epochResult.utc! },
              { label: 'ISO 8601', value: epochResult.iso! },
              { label: 'Seconds', value: String(epochResult.seconds!) },
              { label: 'Millis', value: String(epochResult.milliseconds!) },
              { label: 'Relative', value: epochResult.relative! },
            ].map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-2 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] dark:border-slate-800 dark:bg-slate-950/70"
              >
                <span className="shrink-0 font-semibold text-slate-500">{row.label}</span>
                <span className="min-w-0 truncate text-right font-mono text-slate-900 dark:text-slate-100">
                  {row.value}
                </span>
                <CopyButton text={row.value} compact onCopied={onToast} />
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Cron Expression Parser */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-1.5 flex items-center justify-between">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
            <CalendarClock className="h-3.5 w-3.5 text-cyan-500" /> Cron Helper (5-field)
          </span>
          <CopyButton text={state.cronInput} compact onCopied={onToast} />
        </div>

        <input
          type="text"
          value={state.cronInput}
          onChange={(e) => onChange({ ...state, cronInput: e.target.value })}
          placeholder="*/15 * * * *"
          className="w-full min-w-0 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
        />

        <div className="mt-1.5 flex flex-wrap gap-1">
          {CRON_PRESETS.map((p) => (
            <button
              key={p.label}
              type="button"
              onClick={() => onChange({ ...state, cronInput: p.expr })}
              className="rounded border border-slate-300 px-1.5 py-0.5 text-[10px] text-slate-600 hover:border-cyan-500 hover:text-cyan-600 dark:border-slate-700 dark:text-slate-400 dark:hover:text-cyan-300"
            >
              {p.label}
            </button>
          ))}
        </div>

        {state.cronInput.trim() && !cronResult.valid && (
          <p className="mt-2 text-[11px] text-rose-600 dark:text-rose-400">{cronResult.error}</p>
        )}

        {cronResult.valid && (
          <div className="mt-2 flex flex-col gap-1.5">
            <div className="rounded-md bg-cyan-500/10 px-2.5 py-1.5 text-xs font-medium text-cyan-800 dark:text-cyan-200">
              {cronResult.description}
            </div>
            {cronResult.nextRuns && cronResult.nextRuns.length > 0 && (
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Next 5 Runs (Local)
                </span>
                {cronResult.nextRuns.map((run, idx) => (
                  <div
                    key={idx}
                    className="font-mono text-[11px] text-slate-700 dark:text-slate-300"
                  >
                    {idx + 1}. {run}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
