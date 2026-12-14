import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useUiStore } from '../stores/uiStore';

export function ToastContainer() {
  const { toasts, removeToast } = useUiStore();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed right-4 top-4 z-[100] flex max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-center gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg backdrop-blur-md transition-all ${
            t.type === 'success'
              ? 'border-emerald-200 bg-emerald-50/95 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/90 dark:text-emerald-200'
              : t.type === 'error'
                ? 'border-rose-200 bg-rose-50/95 text-rose-800 dark:border-rose-800 dark:bg-rose-950/90 dark:text-rose-200'
                : 'border-violet-200 bg-white/95 text-slate-800 dark:border-violet-800 dark:bg-slate-900/95 dark:text-slate-100'
          }`}
        >
          {t.type === 'success' && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />}
          {t.type === 'error' && <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />}
          {t.type === 'info' && <Info className="h-4 w-4 shrink-0 text-violet-500" />}
          <span className="flex-1">{t.message}</span>
          <button onClick={() => removeToast(t.id)} className="opacity-60 hover:opacity-100">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
