import { useMemo, useState } from 'react';
import { ArrowUpDown, Trash2 } from 'lucide-react';
import { computeLineDiff } from '../utils/diff';

export interface DiffState {
  original: string;
  modified: string;
}

interface DiffToolProps {
  state: DiffState;
  onChange: (next: DiffState) => void;
}

export function DiffTool({ state, onChange }: DiffToolProps) {
  const [normalizeJson, setNormalizeJson] = useState(false);
  const [ignoreWhitespace, setIgnoreWhitespace] = useState(false);

  const diff = useMemo(
    () =>
      computeLineDiff(state.original, state.modified, {
        normalizeJson,
        ignoreWhitespace,
      }),
    [state.original, state.modified, normalizeJson, ignoreWhitespace],
  );

  return (
    <div className="flex flex-col gap-2.5">
      {/* Options bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
          <label className="inline-flex cursor-pointer items-center gap-1">
            <input
              type="checkbox"
              checked={normalizeJson}
              onChange={(e) => setNormalizeJson(e.target.checked)}
              className="accent-cyan-500"
            />
            Sort JSON Keys
          </label>
          <label className="inline-flex cursor-pointer items-center gap-1">
            <input
              type="checkbox"
              checked={ignoreWhitespace}
              onChange={(e) => setIgnoreWhitespace(e.target.checked)}
              className="accent-cyan-500"
            />
            Trim Spaces
          </label>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChange({ original: state.modified, modified: state.original })}
            title="Swap Original and Modified"
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowUpDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChange({ original: '', modified: '' })}
            title="Clear both"
            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:text-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Stacked inputs optimized for 320px side panel */}
      <div className="grid grid-cols-1 gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-rose-600 dark:text-rose-400">
            Original (A)
          </label>
          <textarea
            value={state.original}
            onChange={(e) => onChange({ ...state, original: e.target.value })}
            spellCheck={false}
            rows={4}
            placeholder="Paste original snippet or JSON…"
            className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
            Modified (B)
          </label>
          <textarea
            value={state.modified}
            onChange={(e) => onChange({ ...state, modified: e.target.value })}
            spellCheck={false}
            rows={4}
            placeholder="Paste modified snippet or JSON…"
            className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px] text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {diff.error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          {diff.error}
        </div>
      )}

      {/* Inline Unified Diff Output */}
      {!diff.error && (
        <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-1.5 text-[11px] dark:border-slate-800">
            <span className="font-semibold text-slate-500">Unified Diff</span>
            <div className="flex items-center gap-2 font-mono font-semibold">
              <span className="text-emerald-600 dark:text-emerald-400">+{diff.added}</span>
              <span className="text-rose-600 dark:text-rose-400">-{diff.removed}</span>
            </div>
          </div>

          <div className="dev-scroll max-h-60 overflow-auto p-1.5 font-mono text-[11px] leading-relaxed">
            {diff.lines.length === 0 ? (
              <p className="p-2 italic text-slate-400">Paste two snippets above to compare…</p>
            ) : (
              diff.lines.map((line, idx) => (
                <div
                  key={idx}
                  className={`flex gap-1.5 whitespace-pre-wrap break-all rounded px-1.5 py-0.5 ${
                    line.type === 'add'
                      ? 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                      : line.type === 'remove'
                        ? 'bg-rose-500/15 text-rose-800 dark:text-rose-200'
                        : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  <span className="w-3 shrink-0 select-none font-bold">
                    {line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' '}
                  </span>
                  <span className="min-w-0 flex-1">{line.text || ' '}</span>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
