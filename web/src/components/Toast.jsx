import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ toast, onClose }) {
  if (!toast || !toast.show) return null;

  const isSuccess = toast.type === 'success';
  const isError = toast.type === 'error';
  const isWarning = toast.type === 'warning';

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-6 right-6 z-[9999] flex items-center space-x-3 px-4 py-3 rounded-xl shadow-lg border backdrop-blur-xl transition-all duration-200 animate-in slide-in-from-bottom-5 bg-surface/95 border-light text-primary max-w-md"
    >
      <div className="shrink-0">
        {isSuccess && <CheckCircle2 className="w-4 h-4 text-emerald-500" />}
        {isError && <AlertCircle className="w-4 h-4 text-rose-500" />}
        {isWarning && <AlertCircle className="w-4 h-4 text-amber-500" />}
        {!isSuccess && !isError && !isWarning && <Info className="w-4 h-4 text-brand-active" />}
      </div>
      <div className="flex-1 text-xs font-medium leading-relaxed">
        {toast.message}
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close notification"
        className="ui-icon-btn p-1"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
