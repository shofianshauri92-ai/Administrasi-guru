import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ToastContainer: React.FC = () => {
  const { toasts, dismissToast, isAuthenticated } = useApp();

  if (toasts.length === 0) return null;

  return (
    <div
      className={`fixed right-4 z-50 flex w-full max-w-sm flex-col gap-2 px-4 sm:px-0 no-print ${
        isAuthenticated ? 'bottom-18 lg:bottom-16' : 'bottom-4'
      }`}
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const Icon =
          toast.type === 'success'
            ? CheckCircle2
            : toast.type === 'error'
            ? AlertCircle
            : Info;
        const tone =
          toast.type === 'success'
            ? 'border-emerald-200 bg-white text-slate-900'
            : toast.type === 'error'
            ? 'border-red-200 bg-white text-slate-900'
            : 'border-blue-200 bg-white text-slate-900';
        const iconTone =
          toast.type === 'success'
            ? 'text-emerald-600'
            : toast.type === 'error'
            ? 'text-red-600'
            : 'text-[#2563EB]';

        return (
          <div
            key={toast.id}
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg ${tone}`}
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${iconTone}`} />
            <p className="flex-1 text-sm leading-snug text-slate-800">{toast.message}</p>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Tutup notifikasi"
              className="text-slate-400 hover:text-slate-600"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
