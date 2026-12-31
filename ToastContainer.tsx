import { Droplets, OctagonAlert, X } from 'lucide-react';
import type { ToastItem } from '../types/esp32';

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Live flow notifications"
      className="fixed bottom-20 md:bottom-6 right-4 left-4 sm:left-auto sm:w-96 z-50 flex flex-col gap-2.5 pointer-events-none"
    >
      {toasts.map((toast) => {
        const isStarted = toast.kind === 'flow_started';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto animate-toast-enter bg-white border rounded-xl p-4 shadow-lg flex items-start gap-3 ${
              isStarted ? 'border-sky-200' : 'border-slate-300'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                isStarted ? 'bg-sky-50 text-sky-600' : 'bg-slate-100 text-slate-700'
              }`}
              aria-hidden="true"
            >
              {isStarted ? (
                <Droplets className="w-5 h-5" />
              ) : (
                <OctagonAlert className="w-5 h-5" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-900">
                {isStarted ? '💧 ' : '🛑 '}
                {toast.title}
              </p>
              <p className="text-xs text-slate-600 mt-0.5">{toast.message}</p>
              {toast.detail && (
                <p className="text-xs font-mono tabular-nums font-medium text-slate-800 mt-1">
                  {toast.detail}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label={`Dismiss ${toast.title}`}
              className="min-h-[36px] min-w-[36px] -mr-1 -mt-1 flex items-center justify-center text-slate-400 hover:text-slate-700 rounded-lg transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
