import { useEffect, useState } from 'react';
import { ArrowUpDown, Trash2 } from 'lucide-react';
import {
  computeHash,
  decodeBase64,
  decodeHtmlEntities,
  decodeUrlText,
  encodeBase64,
  encodeHtmlEntities,
  encodeUrlText,
  type HashAlgorithm,
} from '../utils/encoders';
import { CopyButton } from '../components/CopyButton';

type EncoderMode = 'base64' | 'url' | 'html' | 'hash';

interface EncodersToolProps {
  input: string;
  onChange: (next: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

const HASH_ALGOS: HashAlgorithm[] = ['SHA-256', 'SHA-512', 'SHA-384', 'SHA-1'];

export function EncodersTool({ input, onChange, onToast }: EncodersToolProps) {
  const [mode, setMode] = useState<EncoderMode>('base64');
  const [direction, setDirection] = useState<'encode' | 'decode'>('encode');
  const [urlSafeBase64, setUrlSafeBase64] = useState(false);
  const [uppercaseHash, setUppercaseHash] = useState(false);
  const [hashes, setHashes] = useState<Record<HashAlgorithm, string>>({
    'SHA-1': '',
    'SHA-256': '',
    'SHA-384': '',
    'SHA-512': '',
  });

  useEffect(() => {
    if (mode !== 'hash') return;
    let cancelled = false;
    void (async () => {
      if (!input) {
        if (!cancelled) {
          setHashes({ 'SHA-1': '', 'SHA-256': '', 'SHA-384': '', 'SHA-512': '' });
        }
        return;
      }
      const entries = await Promise.all(
        HASH_ALGOS.map(async (algo) => [algo, await computeHash(input, algo, uppercaseHash)] as const),
      );
      if (!cancelled) {
        setHashes(Object.fromEntries(entries) as Record<HashAlgorithm, string>);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [input, mode, uppercaseHash]);

  let output = '';
  let error: string | undefined;

  if (mode !== 'hash' && input) {
    if (mode === 'base64') {
      if (direction === 'encode') {
        output = encodeBase64(input, urlSafeBase64);
      } else {
        const res = decodeBase64(input);
        output = res.value ?? '';
        error = res.error;
      }
    } else if (mode === 'url') {
      if (direction === 'encode') {
        output = encodeUrlText(input);
      } else {
        const res = decodeUrlText(input);
        output = res.value ?? '';
        error = res.error;
      }
    } else if (mode === 'html') {
      output = direction === 'encode' ? encodeHtmlEntities(input) : decodeHtmlEntities(input);
    }
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* Sub-mode tabs */}
      <div className="grid grid-cols-4 gap-1 rounded-lg border border-slate-300 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-900">
        {(
          [
            ['base64', 'Base64'],
            ['url', 'URL'],
            ['html', 'HTML'],
            ['hash', 'Hash'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={`rounded-md py-1 text-[11px] font-semibold transition-colors ${
              mode === id
                ? 'bg-white text-cyan-700 shadow-sm dark:bg-slate-800 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {mode !== 'hash' ? (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDirection('encode')}
              className={`rounded-md px-2 py-1 text-xs font-medium ${
                direction === 'encode'
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Encode
            </button>
            <button
              type="button"
              onClick={() => setDirection('decode')}
              className={`rounded-md px-2 py-1 text-xs font-medium ${
                direction === 'decode'
                  ? 'bg-cyan-600 text-white'
                  : 'border border-slate-300 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              Decode
            </button>
            {mode === 'base64' && direction === 'encode' && (
              <label className="ml-1 inline-flex cursor-pointer items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={urlSafeBase64}
                  onChange={(e) => setUrlSafeBase64(e.target.checked)}
                  className="accent-cyan-500"
                />
                URL-safe
              </label>
            )}
          </div>
        ) : (
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={uppercaseHash}
              onChange={(e) => setUppercaseHash(e.target.checked)}
              className="accent-cyan-500"
            />
            Uppercase Hex
          </label>
        )}

        <div className="flex items-center gap-1">
          {mode !== 'hash' && output && (
            <button
              type="button"
              onClick={() => {
                onChange(output);
                setDirection((d) => (d === 'encode' ? 'decode' : 'encode'));
              }}
              title="Swap output into input"
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowUpDown className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onChange('')}
            disabled={!input}
            title="Clear input"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:text-rose-500 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Input */}
      <textarea
        value={input}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        rows={5}
        placeholder={
          mode === 'hash'
            ? 'Enter text to compute offline SHA-1 / SHA-256 / SHA-384 / SHA-512 hashes…'
            : `Enter text to ${direction} (${mode.toUpperCase()})…`
        }
        className="dev-scroll w-full min-w-0 resize-y rounded-lg border border-slate-300 bg-white p-2.5 font-mono text-xs text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      {error && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Output */}
      {mode !== 'hash' ? (
        <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
            <span className="text-[11px] font-semibold text-slate-500">Output</span>
            <CopyButton text={output} compact onCopied={onToast} />
          </div>
          <pre className="dev-scroll max-h-48 min-h-[84px] overflow-auto whitespace-pre-wrap break-all p-2.5 font-mono text-xs text-slate-900 dark:text-slate-100">
            {output || <span className="italic text-slate-400">Result appears here…</span>}
          </pre>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {HASH_ALGOS.map((algo) => (
            <div
              key={algo}
              className="rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="mb-1 flex items-center justify-between">
                <span className="text-[11px] font-semibold text-cyan-700 dark:text-cyan-300">
                  {algo}
                </span>
                <CopyButton text={hashes[algo]} compact onCopied={onToast} />
              </div>
              <div className="break-all font-mono text-[11px] text-slate-800 dark:text-slate-200">
                {hashes[algo] || <span className="italic text-slate-400">—</span>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
