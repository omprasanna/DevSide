import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import {
  generateHexToken,
  generateNanoId,
  generateSecret,
  generateUlid,
  generateUuidV4,
} from '../utils/generators';
import { CopyButton } from '../components/CopyButton';

type GeneratorKind = 'uuid' | 'ulid' | 'nanoid' | 'secret' | 'hex';

interface GeneratorsToolProps {
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function GeneratorsTool({ onToast }: GeneratorsToolProps) {
  const [kind, setKind] = useState<GeneratorKind>('uuid');
  const [count, setCount] = useState(5);
  const [length, setLength] = useState(24);
  const [uppercase, setUppercase] = useState(true);
  const [lowercase, setLowercase] = useState(true);
  const [digits, setDigits] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [results, setResults] = useState<string[]>([]);
  const [entropyBits, setEntropyBits] = useState<number | null>(null);

  const regenerate = useCallback(() => {
    const items: string[] = [];
    let bits: number | null = null;
    for (let i = 0; i < count; i++) {
      if (kind === 'uuid') items.push(generateUuidV4());
      else if (kind === 'ulid') items.push(generateUlid());
      else if (kind === 'nanoid') items.push(generateNanoId(length));
      else if (kind === 'hex') items.push(generateHexToken(Math.max(8, Math.floor(length / 2))));
      else {
        const res = generateSecret({ length, uppercase, lowercase, digits, symbols });
        items.push(res.value);
        bits = res.entropyBits;
      }
    }
    setResults(items);
    setEntropyBits(bits);
  }, [count, digits, kind, length, lowercase, symbols, uppercase]);

  useEffect(() => {
    regenerate();
  }, [regenerate]);

  return (
    <div className="flex flex-col gap-2.5">
      {/* Generator type tabs */}
      <div className="grid grid-cols-5 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
        {(
          [
            ['uuid', 'UUID'],
            ['ulid', 'ULID'],
            ['nanoid', 'NanoID'],
            ['secret', 'Secret'],
            ['hex', 'Hex'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setKind(id)}
            className={`rounded-md py-1 text-[11px] font-semibold transition-colors ${
              kind === id
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Options */}
      <div className="rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            Count
            <select
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
              className="rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-950"
            >
              {[1, 3, 5, 10, 20].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>

          {(kind === 'nanoid' || kind === 'secret' || kind === 'hex') && (
            <label className="flex flex-1 items-center gap-2 text-slate-600 dark:text-slate-300">
              <span className="shrink-0">{kind === 'hex' ? 'Chars' : 'Len'}: {length}</span>
              <input
                type="range"
                min={kind === 'hex' ? 16 : 8}
                max={64}
                step={kind === 'hex' ? 2 : 1}
                value={length}
                onChange={(e) => setLength(Number(e.target.value))}
                className="w-full accent-cyan-500"
              />
            </label>
          )}
        </div>

        {kind === 'secret' && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            {[
              ['A-Z', uppercase, setUppercase],
              ['a-z', lowercase, setLowercase],
              ['0-9', digits, setDigits],
              ['!@#', symbols, setSymbols],
            ].map(([label, checked, setter]) => (
              <label key={label as string} className="inline-flex cursor-pointer items-center gap-1">
                <input
                  type="checkbox"
                  checked={checked as boolean}
                  onChange={(e) => (setter as (v: boolean) => void)(e.target.checked)}
                  className="accent-cyan-500"
                />
                <span className="font-mono">{label as string}</span>
              </label>
            ))}
          </div>
        )}

        <div className="mt-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={regenerate}
            className="inline-flex items-center gap-1.5 rounded-md bg-cyan-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-500"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Regenerate
          </button>

          <div className="flex items-center gap-1.5">
            {entropyBits !== null && (
              <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-3 w-3" /> {entropyBits} bits
              </span>
            )}
            <CopyButton text={results.join('\n')} label="Copy All" onCopied={onToast} />
          </div>
        </div>
      </div>

      {/* Generated list */}
      <div className="flex flex-col gap-1.5">
        {results.map((val, idx) => (
          <div
            key={`${idx}-${val}`}
            className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 dark:border-slate-800 dark:bg-slate-900"
          >
            <span className="min-w-0 flex-1 break-all font-mono text-[11px] text-slate-900 dark:text-slate-100">
              {val}
            </span>
            <CopyButton text={val} compact onCopied={onToast} />
          </div>
        ))}
      </div>
    </div>
  );
}
