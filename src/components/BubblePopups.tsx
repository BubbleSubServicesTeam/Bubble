import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

type ToastKind = 'success' | 'error' | 'info';

type ToastItem = { id: number; message: string; kind: ToastKind };

type ConfirmOptions = {
  title?: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
};

type ConfirmRequest = { id: number; options: ConfirmOptions; resolve: (value: boolean) => void };

let toastSeq = 0;
let confirmSeq = 0;

const toastListeners = new Set<(item: ToastItem) => void>();
const confirmListeners = new Set<(request: ConfirmRequest) => void>();

export function bubbleToast(message: string, kind: ToastKind = 'info') {
  const item: ToastItem = { id: ++toastSeq, message, kind };
  toastListeners.forEach((listener) => listener(item));
}

export function bubbleConfirm(options: string | ConfirmOptions): Promise<boolean> {
  const resolved: ConfirmOptions = typeof options === 'string' ? { message: options } : options;
  return new Promise((resolve) => {
    const request: ConfirmRequest = { id: ++confirmSeq, options: resolved, resolve };
    confirmListeners.forEach((listener) => listener(request));
  });
}

const toastIcon: Record<ToastKind, { Icon: typeof Info; className: string }> = {
  success: { Icon: CheckCircle2, className: 'text-emerald-400' },
  error: { Icon: AlertTriangle, className: 'text-amber-400' },
  info: { Icon: Info, className: 'text-sky-400' },
};

export default function BubblePopupHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null);

  useEffect(() => {
    const onToast = (item: ToastItem) => {
      setToasts((current) => [...current, item]);
      setTimeout(() => {
        setToasts((current) => current.filter((t) => t.id !== item.id));
      }, 4000);
    };
    const onConfirm = (request: ConfirmRequest) => {
      setConfirmRequest((current) => {
        if (current) current.resolve(false);
        return request;
      });
    };
    toastListeners.add(onToast);
    confirmListeners.add(onConfirm);
    return () => {
      toastListeners.delete(onToast);
      confirmListeners.delete(onConfirm);
    };
  }, []);

  function closeConfirm(value: boolean) {
    if (!confirmRequest) return;
    confirmRequest.resolve(value);
    setConfirmRequest(null);
  }

  const confirm = confirmRequest?.options;

  return (
    <>
      <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[30000] flex flex-col items-center gap-2 pointer-events-none px-4 w-full max-w-md">
        {toasts.map((toast) => {
          const { Icon, className } = toastIcon[toast.kind];
          return (
            <div
              key={toast.id}
              className="pointer-events-auto w-full flex items-start gap-3 rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-white/10 px-4 py-3 shadow-2xl animate-in"
              style={{ animation: 'bubblePopupIn 0.22s cubic-bezier(0.16, 1, 0.3, 1)' }}
            >
              <Icon size={18} className={`${className} flex-shrink-0 mt-0.5`} />
              <p className="flex-1 min-w-0 text-[13px] leading-snug text-slate-800 dark:text-slate-100 break-words">
                {toast.message}
              </p>
              <button
                onClick={() => setToasts((current) => current.filter((t) => t.id !== toast.id))}
                className="w-6 h-6 rounded-full flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors flex-shrink-0"
                aria-label="Dismiss"
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>

      {confirm && (
        <div
          className="fixed inset-0 z-[30010] flex items-center justify-center p-4 bg-black/55 backdrop-blur-sm animate-in"
          style={{ animation: 'bubbleFadeIn 0.18s ease-out' }}
          onClick={() => closeConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-white/10 shadow-2xl overflow-hidden"
            style={{ animation: 'bubblePopupIn 0.22s cubic-bezier(0.16, 1, 0.3, 1)' }}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
            aria-modal="true"
          >
            <div className="px-5 pt-5 pb-4">
              {confirm.title && (
                <h2 className="text-slate-900 dark:text-white font-bold text-[16px] mb-2">{confirm.title}</h2>
              )}
              <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{confirm.message}</p>
            </div>
            <div className="flex items-center justify-end gap-2 px-5 py-4 border-t border-slate-200 dark:border-white/5 bg-slate-50 dark:bg-white/[0.02]">
              <button
                onClick={() => closeConfirm(false)}
                className="px-4 py-2 rounded-xl text-[13px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-white/[0.05] hover:bg-slate-200 dark:hover:bg-white/[0.1] transition-all"
              >
                {confirm.cancelLabel ?? 'Cancel'}
              </button>
              <button
                onClick={() => closeConfirm(true)}
                className={`px-4 py-2 rounded-xl text-[13px] font-semibold text-white transition-all shadow-lg ${
                  confirm.danger
                    ? 'bg-red-500 hover:bg-red-400 shadow-red-500/20'
                    : 'bg-sky-500 hover:bg-sky-400 shadow-sky-500/20'
                }`}
              >
                {confirm.confirmLabel ?? 'Confirm'}
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes bubblePopupIn {
          0% { opacity: 0; transform: translateY(-10px) scale(0.96); }
          100% { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes bubbleFadeIn {
          0% { opacity: 0; }
          100% { opacity: 1; }
        }
      `}</style>
    </>
  );
}
