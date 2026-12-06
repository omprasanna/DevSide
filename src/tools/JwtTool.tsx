import { useMemo } from 'react';
import { ShieldAlert, CheckCircle2, XCircle, Clock, Trash2, KeyRound } from 'lucide-react';
import { decodeJwt, SAMPLE_JWT } from '../utils/jwt';
import { CopyButton } from '../components/CopyButton';

interface JwtToolProps {
  value: string;
  onChange: (next: string) => void;
  onToast: (msg: string, tone?: 'success' | 'info' | 'error') => void;
}

export function JwtTool({ value, onChange, onToast }: JwtToolProps) {
  const result = useMemo(() => decodeJwt(value), [value]);

  const headerJson = result.header ? JSON.stringify(result.header, null, 2) : '';
  const payloadJson = result.payload ? JSON.stringify(result.payload, null, 2) : '';

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Encoded Token
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              onChange(SAMPLE_JWT);
              onToast('Loaded sample JWT', 'info');
            }}
            className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
          >
            <KeyRound className="h-3.5 w-3.5" />
            Sample
          </button>
          <button
            type="button"
            onClick={() => onChange('')}
            disabled={!value}
            title="Clear JWT"
            className="inline-flex items-center rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-600 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-rose-950/50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        rows={4}
        placeholder="Paste eyJhbGciOi... (Bearer prefix optional)"
        className="dev-scroll w-full min-w-0 resize-y break-all rounded-lg border border-slate-300 bg-white p-2 font-mono text-[11px] leading-relaxed text-slate-900 outline-none focus:border-cyan-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      />

      {/* Offline signature verification disclaimer */}
      <div className="flex items-start gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-800 dark:text-amber-200">
        <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        <span>
          Decoded 100% offline via Base64URL. Decoding inspects claims only and does{' '}
          <strong>not</strong> verify cryptographic signatures.
        </span>
      </div>

      {value.trim() && !result.valid && (
        <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-2 text-xs text-rose-700 dark:text-rose-300">
          {result.error}
        </div>
      )}

      {result.valid && (
        <>
          {/* Expiration / validity status badge */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-xs font-medium ${
              result.status === 'valid'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                : result.status === 'expired'
                  ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
            }`}
          >
            <span className="inline-flex items-center gap-1.5 font-semibold">
              {result.status === 'valid' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : result.status === 'expired' ? (
                <XCircle className="h-4 w-4" />
              ) : (
                <Clock className="h-4 w-4" />
              )}
              {result.status === 'valid'
                ? 'Valid (Not Expired)'
                : result.status === 'expired'
                  ? 'Expired'
                  : result.status === 'not-yet-valid'
                    ? 'Not Yet Valid (nbf)'
                    : 'No Expiry Claim'}
            </span>
            <span className="font-mono text-[11px] opacity-90">{result.statusDetail}</span>
          </div>

          {/* Parsed timestamp claims */}
          {result.timestamps && result.timestamps.length > 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Timestamp Claims
              </div>
              <div className="flex flex-col gap-1.5">
                {result.timestamps.map((ts) => (
                  <div
                    key={ts.key}
                    className="flex flex-col rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] dark:border-slate-800 dark:bg-slate-950/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-cyan-700 dark:text-cyan-300">
                        {ts.label}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500">{ts.relative}</span>
                    </div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                      {ts.local}
                    </div>
                    <div className="font-mono text-[10px] text-slate-500">
                      Unix: {ts.unix} · {ts.iso}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Header JSON */}
          <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-rose-600 dark:text-rose-400">
                Header
              </span>
              <CopyButton text={headerJson} label="Copy Header" compact onCopied={onToast} />
            </div>
            <pre className="dev-scroll overflow-x-auto p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
              {headerJson}
            </pre>
          </div>

          {/* Payload JSON */}
          <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-purple-600 dark:text-purple-400">
                Payload
              </span>
              <CopyButton text={payloadJson} label="Copy Payload" compact onCopied={onToast} />
            </div>
            <pre className="dev-scroll overflow-x-auto p-2.5 font-mono text-[11px] leading-relaxed text-slate-800 dark:text-slate-200">
              {payloadJson}
            </pre>
          </div>

          {/* Raw Signature */}
          <div className="rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-2.5 py-1.5 dark:border-slate-800">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-cyan-600 dark:text-cyan-400">
                Signature (Base64URL)
              </span>
              <CopyButton text={result.signature ?? ''} compact onCopied={onToast} />
            </div>
            <div className="break-all p-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300">
              {result.signature || <span className="italic text-slate-400">(unsigned)</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
