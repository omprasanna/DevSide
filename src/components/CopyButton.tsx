import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyButtonProps {
  text: string;
  label?: string;
  compact?: boolean;
  onCopied?: (msg: string) => void;
  className?: string;
}

export function CopyButton({
  text,
  label = 'Copy',
  compact = false,
  onCopied,
  className = '',
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback copy for restricted contexts
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    onCopied?.('Copied to clipboard');
    window.setTimeout(() => setCopied(false), 1400);
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      disabled={!text}
      title={copied ? 'Copied!' : label}
      className={`inline-flex items-center justify-center gap-1 rounded-md border font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
        compact ? 'px-1.5 py-1 text-[11px]' : 'px-2 py-1 text-xs'
      } ${
        copied
          ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
          : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
      } ${className}`}
    >
      {copied ? <Check className="h-3.5 w-3.5 shrink-0" /> : <Copy className="h-3.5 w-3.5 shrink-0" />}
      {!compact && <span>{copied ? 'Copied!' : label}</span>}
    </button>
  );
}
