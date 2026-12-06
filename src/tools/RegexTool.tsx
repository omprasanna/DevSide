import { useEffect, useState } from 'react';
import { AlertCircle, Sparkles } from 'lucide-react';
import {
  ALL_REGEX_FLAGS,
  REGEX_PRESETS,
  type RegexEvalResult,
  type RegexFlag,
} from '../utils/regex';
import {
  createRegexEvaluation,
  type RegexEvaluation,
} from '../utils/regexRunner';
import { CopyButton } from '../components/CopyButton';

export interface RegexState {
  pattern: string;
  flags: RegexFlag[];
  text: string;
}

interface RegexToolProps {
  state: RegexState;
  onChange: (next: RegexState) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const MATCH_PALETTE = [
  'bg-cyan-500/30 text-cyan-950 dark:bg-cyan-400/30 dark:text-cyan-100 ring-1 ring-cyan-500/50',
  'bg-amber-500/30 text-amber-950 dark:bg-amber-400/30 dark:text-amber-100 ring-1 ring-amber-500/50',
  'bg-emerald-500/30 text-emerald-950 dark:bg-emerald-400/30 dark:text-emerald-100 ring-1 ring-emerald-500/50',
  'bg-purple-500/30 text-purple-950 dark:bg-purple-400/30 dark:text-purple-100 ring-1 ring-purple-500/50',
];

/** Rendered before the first async evaluation completes (never runs user regex). */
function pendingResult(text: string): RegexEvalResult {
  return {
    valid: true,
    matches: [],
    segments: text ? [{ text, isMatch: false }] : [],
  };
}

export function RegexTool({ state, onChange, onToast }: RegexToolProps) {
  const [result, setResult] = useState<RegexEvalResult>(() => pendingResult(state.text));

  // Evaluate on a worker so catastrophic backtracking cannot freeze the side
  // panel. The short debounce also coalesces bursts of keystrokes.
  useEffect(() => {
    let active = true;
    let evaluation: RegexEvaluation | null = null;

    const debounceTimer = window.setTimeout(() => {
      evaluation = createRegexEvaluation(state.pattern, state.flags, state.text);
      void evaluation.promise.then((next) => {
        if (active) setResult(next);
      });
    }, 120);

    return () => {
      active = false;
      window.clearTimeout(debounceTimer);
      evaluation?.cancel();
    };
  }, [state.pattern, state.flags, state.text]);

  const toggleFlag = (flag: RegexFlag) => {
    const exists = state.flags.includes(flag);
    const nextFlags = exists
      ? state.flags.filter((f) => f !== flag)
      : [...state.flags, flag];
    onChange({ ...state, flags: nextFlags });
  };

  const applyPreset = (presetId: string) => {
    const preset = REGEX_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    onChange({
      pattern: preset.pattern,
      flags: preset.flags,
      text: preset.sample,
    });
    onToast(`Loaded ${preset.label} preset`, 'info');
  };

  const regexLiteral = state.pattern ? `/${state.pattern}/${state.flags.join('')}` : '';

  return (
    <div className="flex flex-col gap-2.5">
      {/* Preset picker */}
      <div className="flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-500" />
        <select
          aria-label="Insert regex preset"
          defaultValue=""
          onChange={(e) => {
            if (e.target.value) {
              applyPreset(e.target.value);
              e.target.value = '';
            }
          }}
          className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
        >
          <option value="" disabled>
            Quick-insert preset pattern…
          </option>
          {REGEX_PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        <CopyButton text={regexLiteral} label="Copy /re/" compact onCopied={onToast} />
      </div>

      {/* Pattern input + flags */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center rounded-lg border border-slate-300 bg-white px-2 py-1.5 focus-within:border-cyan-500 focus-within:ring-1 focus-within:ring-cyan-500 dark:border-slate-700 dark:bg-slate-900">
          <span className="select-none font-mono text-xs text-slate-400">/</span>
          <input
            type="text"
            value={state.pattern}
            onChange={(e) => onChange({ ...state, pattern: e.target.value })}
            spellCheck={false}
            placeholder="Enter regex pattern…"
            className="min-w-0 flex-1 bg-transparent px-1 font-mono text-xs text-slate-900 outline-none dark:text-slate-100"
          />
          <span className="select-none font-mono text-xs text-slate-400">
            /{state.flags.join('')}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {ALL_REGEX_FLAGS.map((flag) => {
              const active = state.flags.includes(flag);
              return (
                <button
                  key={flag}
                  type="button"
                  onClick={() => toggleFlag(flag)}
                  aria-pressed={active}
                  title={`Toggle /${flag} flag`}
                  className={`rounded-md px-2 py-0.5 font-mono text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-cyan-600 text-white dark:bg-cyan-500/25 dark:text-cyan-300 dark:ring-1 dark:ring-cyan-500/50'
                      : 'border border-slate-300 bg-white text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {flag}
                </button>
              );
            })}
          </div>

          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {result.matches.length} {result.matches.length === 1 ? 'match' : 'matches'}
            {result.truncated ? '+' : ''}
          </span>
        </div>
      </div>

      {!result.valid && (
        <div className="flex items-start gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 font-mono text-[11px] text-rose-700 dark:text-rose-300">
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="break-words">{result.error}</span>
        </div>
      )}

      {/* Test string input */}
      <div className="flex flex-col gap-1">
        <label className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
          Test String
        </label>
        <textarea
          value={state.text}
          onChange={(e) => onChange({ ...state, text: e.target.value })}
          spellCheck={false}
          rows={4}
          placeholder="Type or paste text to test against your pattern…"
          className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      </div>

      {/* Live Highlighted Preview */}
      <div className="flex flex-col gap-1">
        <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
          Live Match Highlights
        </span>
        <div className="dev-scroll max-h-36 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-200">
          {result.segments.length === 0 ? (
            <span className="italic text-slate-400">Matches will highlight here…</span>
          ) : (
            result.segments.map((seg, idx) =>
              seg.isMatch ? (
                <mark
                  key={idx}
                  className={`rounded-sm px-0.5 ${
                    MATCH_PALETTE[(seg.matchIndex ?? 0) % MATCH_PALETTE.length]
                  }`}
                >
                  {seg.text}
                </mark>
              ) : (
                <span key={idx}>{seg.text}</span>
              ),
            )
          )}
        </div>
      </div>

      {/* Match summary & capture groups */}
      {result.matches.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
            Matches & Capture Groups
          </span>
          <div className="dev-scroll flex max-h-52 flex-col gap-1.5 overflow-y-auto">
            {result.matches.slice(0, 50).map((m) => (
              <div
                key={`${m.matchIndex}-${m.start}`}
                className="rounded-lg border border-slate-200 bg-white p-2 font-mono text-[11px] dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                    Match #{m.matchIndex + 1}
                  </span>
                  <span className="text-[10px] text-slate-500">
                    [{m.start}..{m.end}]
                  </span>
                </div>
                <div className="mt-0.5 break-all text-slate-900 dark:text-slate-100">
                  {m.value === '' ? <em className="text-slate-400">(empty match)</em> : m.value}
                </div>
                {m.groups.length > 0 && (
                  <div className="mt-1.5 flex flex-col gap-0.5 border-t border-slate-200 pt-1 dark:border-slate-800">
                    {m.groups.map((g, gi) => (
                      <div key={gi} className="flex gap-1.5 text-[10px]">
                        <span className="shrink-0 text-slate-500">Group {gi + 1}:</span>
                        <span className="break-all text-emerald-700 dark:text-emerald-300">
                          {g ?? 'undefined'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
                {Object.keys(m.namedGroups).length > 0 && (
                  <div className="mt-1 flex flex-col gap-0.5 border-t border-slate-200 pt-1 dark:border-slate-800">
                    {Object.entries(m.namedGroups).map(([name, val]) => (
                      <div key={name} className="flex gap-1.5 text-[10px]">
                        <span className="shrink-0 text-purple-600 dark:text-purple-400">
                          ?{`<${name}>`}:
                        </span>
                        <span className="break-all text-slate-800 dark:text-slate-200">
                          {val ?? 'undefined'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
