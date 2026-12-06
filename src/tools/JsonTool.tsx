import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Search,
  Trash2,
  FileJson,
  AlertCircle,
  CheckCircle2,
  Code2,
  ListTree,
} from 'lucide-react';
import {
  formatJson,
  minifyJson,
  validateJson,
  matchesJsonQuery,
  SAMPLE_JSON,
} from '../utils/json';
import { CopyButton } from '../components/CopyButton';

interface JsonToolProps {
  value: string;
  onChange: (next: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

interface TreeNodeProps {
  nodeKey: string | null;
  value: unknown;
  query: string;
  depth: number;
}

function TreeNode({ nodeKey, value, query, depth }: TreeNodeProps) {
  const [expanded, setExpanded] = useState(depth < 2);
  const isObject = value !== null && typeof value === 'object';

  if (query.trim() && !matchesJsonQuery(nodeKey, value, query)) {
    return null;
  }

  const isExpanded = query.trim() ? true : expanded;

  if (!isObject) {
    let valClass = 'text-slate-700 dark:text-slate-200';
    let formattedVal = String(value);
    if (typeof value === 'string') {
      valClass = 'text-emerald-700 dark:text-emerald-300';
      formattedVal = `"${value}"`;
    } else if (typeof value === 'number') {
      valClass = 'text-amber-700 dark:text-amber-300';
    } else if (typeof value === 'boolean') {
      valClass = 'text-purple-700 dark:text-purple-300';
    } else if (value === null) {
      valClass = 'text-rose-600 dark:text-rose-400 italic';
      formattedVal = 'null';
    }

    return (
      <div className="flex min-w-0 items-baseline gap-1 py-0.5 pl-4 font-mono text-[11px] leading-relaxed">
        {nodeKey !== null && (
          <span className="shrink-0 text-cyan-700 dark:text-cyan-300">{nodeKey}:</span>
        )}
        <span className={`min-w-0 break-all ${valClass}`}>{formattedVal}</span>
      </div>
    );
  }

  const isArray = Array.isArray(value);
  const entries: Array<[string, unknown]> = isArray
    ? value.map((v, i) => [String(i), v])
    : Object.entries(value as Record<string, unknown>);

  return (
    <div className="font-mono text-[11px]">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className="flex w-full min-w-0 items-center gap-1 rounded px-1 py-0.5 text-left hover:bg-slate-200/70 dark:hover:bg-slate-800/80"
      >
        {isExpanded ? (
          <ChevronDown className="h-3 w-3 shrink-0 text-slate-400" />
        ) : (
          <ChevronRight className="h-3 w-3 shrink-0 text-slate-400" />
        )}
        {nodeKey !== null && (
          <span className="shrink-0 text-cyan-700 dark:text-cyan-300">{nodeKey}:</span>
        )}
        <span className="truncate text-slate-500 dark:text-slate-400">
          {isArray ? `[${entries.length}]` : `{${entries.length}}`}
        </span>
      </button>

      {isExpanded && (
        <div className="ml-3 border-l border-slate-300/80 pl-1.5 dark:border-slate-700/80">
          {entries.length === 0 ? (
            <div className="py-0.5 pl-3 text-[10px] italic text-slate-400">empty</div>
          ) : (
            entries.map(([k, v]) => (
              <TreeNode key={k} nodeKey={k} value={v} query={query} depth={depth + 1} />
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function JsonTool({ value, onChange, onToast }: JsonToolProps) {
  const [viewMode, setViewMode] = useState<'raw' | 'tree'>('raw');
  const [treeQuery, setTreeQuery] = useState('');

  const validation = useMemo(() => validateJson(value), [value]);

  const handleFormat = (spaces: 2 | 4) => {
    const res = formatJson(value, spaces);
    if (res.output !== undefined) {
      onChange(res.output);
      onToast(`Formatted (${spaces} spaces)`);
    } else {
      onToast(res.validation.error ?? 'Invalid JSON', 'error');
    }
  };

  const handleMinify = () => {
    const res = minifyJson(value);
    if (res.output !== undefined) {
      onChange(res.output);
      onToast('JSON minified');
    } else {
      onToast(res.validation.error ?? 'Invalid JSON', 'error');
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => handleFormat(2)}
          className="rounded-md bg-cyan-600 px-2 py-1 text-xs font-medium text-white hover:bg-cyan-500"
        >
          Format 2
        </button>
        <button
          type="button"
          onClick={() => handleFormat(4)}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Format 4
        </button>
        <button
          type="button"
          onClick={handleMinify}
          className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          Minify
        </button>
        <button
          type="button"
          onClick={() => {
            onChange(SAMPLE_JSON);
            onToast('Loaded sample JSON', 'info');
          }}
          className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <FileJson className="h-3.5 w-3.5" />
          Sample
        </button>
        <CopyButton text={value} onCopied={(m) => onToast(m)} />
        <button
          type="button"
          onClick={() => onChange('')}
          disabled={!value}
          title="Clear input"
          className="ml-auto inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* View Mode & Validation Status */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-md border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setViewMode('raw')}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
              viewMode === 'raw'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Code2 className="h-3 w-3" /> Raw
          </button>
          <button
            type="button"
            onClick={() => setViewMode('tree')}
            className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium ${
              viewMode === 'tree'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <ListTree className="h-3 w-3" /> Tree
          </button>
        </div>

        {value.trim() && (
          <div
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium ${
              validation.valid
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
            }`}
          >
            {validation.valid ? (
              <>
                <CheckCircle2 className="h-3 w-3" /> Valid JSON
              </>
            ) : (
              <>
                <AlertCircle className="h-3 w-3" /> Line {validation.line ?? 1}, Col{' '}
                {validation.column ?? 1}
              </>
            )}
          </div>
        )}
      </div>

      {/* Syntax error banner */}
      {value.trim() && !validation.valid && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 font-mono text-[11px] text-rose-700 dark:text-rose-300 break-words">
          <span className="font-semibold">
            Error (Line {validation.line ?? 1}, Col {validation.column ?? 1}):{' '}
          </span>
          {validation.error}
        </div>
      )}

      {/* Raw editor or Collapsible Tree */}
      {viewMode === 'raw' ? (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          spellCheck={false}
          placeholder='Paste JSON here, e.g. {"hello": "world"}'
          rows={15}
          className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
        />
      ) : (
        <div className="flex flex-col gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={treeQuery}
              onChange={(e) => setTreeQuery(e.target.value)}
              placeholder="Filter keys or values…"
              className="w-full min-w-0 rounded-lg border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="dev-scroll max-h-[360px] min-h-[200px] overflow-auto rounded-lg border border-slate-300 bg-white p-2 dark:border-slate-700 dark:bg-slate-900">
            {validation.valid ? (
              treeQuery.trim() && !matchesJsonQuery(null, validation.data, treeQuery) ? (
                <p className="p-2 text-xs text-slate-500">
                  No matching keys or values for &ldquo;{treeQuery.trim()}&rdquo;.
                </p>
              ) : (
                <TreeNode nodeKey={null} value={validation.data} query={treeQuery} depth={0} />
              )
            ) : (
              <p className="p-2 text-xs text-slate-500">
                Enter valid JSON in Raw view to explore the interactive tree.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
