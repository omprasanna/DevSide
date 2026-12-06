import { CheckCircle2, Info, AlertTriangle } from 'lucide-react';

export interface ToastState {
  id: number;
  message: string;
  tone?: 'success' | 'info' | 'error';
}

export function Toast({ toast }: { toast: ToastState | null }) {
  if (!toast) return null;

  const toneClasses =
    toast.tone === 'error'
      ? 'border-rose-500/50 bg-rose-950/95 text-rose-100'
      : toast.tone === 'info'
        ? 'border-cyan-500/50 bg-slate-900/95 text-cyan-100'
        : 'border-emerald-500/50 bg-slate-900/95 text-emerald-200';

  const Icon =
    toast.tone === 'error' ? AlertTriangle : toast.tone === 'info' ? Info : CheckCircle2;

  return (
    <div
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-3 left-3 right-3 z-50 flex justify-center"
    >
      <div
        className={`flex max-w-full items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium shadow-lg backdrop-blur ${toneClasses}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{toast.message}</span>
      </div>
    </div>
  );
}
