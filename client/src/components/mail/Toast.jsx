import { useEffect } from 'react';
import { X, CheckCircle2, AlertCircle } from 'lucide-react';

// Snackbar, bottom-left. toast: { message, undo?: () => void, action?: { label, run }, error?: boolean }
export default function Toast({ toast, onClose }) {
  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(onClose, toast.duration || (toast.undo || toast.action ? 6000 : 4000));
    return () => clearTimeout(t);
  }, [toast, onClose]);

  if (!toast) return null;
  return (
    <div role="status" key={toast.message}
      className="fixed bottom-5 left-1/2 -translate-x-1/2 sm:left-6 sm:translate-x-0 z-50 flex items-center gap-3 pl-4 pr-1.5 h-12 rounded-xl
        glass glass-edge !bg-surface/90 text-ink text-sm shadow-pop max-w-[calc(100vw-32px)] animate-[pop_.18s_ease-out]">
      {toast.error
        ? <AlertCircle size={16} className="text-warn shrink-0" />
        : <CheckCircle2 size={16} className="text-brand shrink-0" />}
      <span className="truncate">{toast.message}</span>
      {toast.action && (
        <button onClick={() => { toast.action.run(); onClose(); }} className="ml-1 px-2.5 h-8 rounded-lg font-semibold text-brand-ink hover:bg-brand-soft">
          {toast.action.label}
        </button>
      )}
      {toast.undo && (
        <button onClick={() => { toast.undo(); onClose(); }} className="ml-1 px-2.5 h-8 rounded-lg font-semibold text-brand-ink hover:bg-brand-soft">
          Undo
        </button>
      )}
      <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-raised text-ink-3" aria-label="Close">
        <X size={15} />
      </button>
    </div>
  );
}
