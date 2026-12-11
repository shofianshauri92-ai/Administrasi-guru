import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { useApp } from '../../context/AppContext';

export const ConfirmDialog: React.FC = () => {
  const { pendingConfirm, resolveConfirm } = useApp();

  useEffect(() => {
    if (!pendingConfirm) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') resolveConfirm(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pendingConfirm, resolveConfirm]);

  if (!pendingConfirm) return null;
  const { options } = pendingConfirm;
  const isDanger = options.variant === 'danger';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#09192D]/55 p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start gap-3.5">
          <div
            className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${
              isDanger ? 'bg-red-50 text-red-600' : 'bg-blue-50 text-[#0F2744]'
            }`}
          >
            {isDanger ? <AlertTriangle className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <h3 id="confirm-dialog-title" className="text-base font-semibold text-[#0F2744]">
              {options.title}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{options.message}</p>
            {options.details && options.details.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs leading-relaxed text-slate-600">
                {options.details.map((item, i) => (
                  <li key={i} className="flex gap-2">
                    <span className="text-slate-400">–</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={() => resolveConfirm(false)}
            className="h-10 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] whitespace-nowrap shrink-0"
          >
            {options.cancelLabel || 'Batal'}
          </button>
          <button
            type="button"
            onClick={() => resolveConfirm(true)}
            className={`h-10 rounded-lg px-4 text-sm font-semibold text-white transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 whitespace-nowrap shrink-0 ${
              isDanger
                ? 'bg-red-600 hover:bg-red-700 focus-visible:outline-red-600'
                : 'bg-[#0F2744] hover:bg-[#16355B] focus-visible:outline-[#2563EB]'
            }`}
          >
            {options.confirmLabel || 'Konfirmasi'}
          </button>
        </div>
      </div>
    </div>
  );
};
