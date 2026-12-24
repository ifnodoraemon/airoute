import {
  Check,
  Copy,
  Pause,
  Play,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';

const ICON_BTN =
  'p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50';

function PauseScrollButton({ isPaused, onTogglePause, isZh }) {
  return (
    <button
      type="button"
      onClick={onTogglePause}
      className={`px-2.5 py-1.5 rounded-lg font-sans text-xs font-medium flex items-center space-x-1.5 border transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50 ${
        isPaused
          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40 hover:bg-amber-500/30'
          : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
      }`}
      title={isPaused
        ? (isZh ? '恢复实时自动滚屏' : 'Resume auto-scroll')
        : (isZh ? '暂停滚屏便于分析排查' : 'Pause auto-scroll')}
    >
      {isPaused
        ? <Play className="w-3.5 h-3.5 text-amber-400" />
        : <Pause className="w-3.5 h-3.5 text-slate-400" />}
      <span>{isPaused ? (isZh ? '已暂停 (点此恢复)' : 'Paused (Resume)') : (isZh ? '暂停滚屏' : 'Pause')}</span>
    </button>
  );
}

export default function ToolbarActions({
  isPaused,
  onTogglePause,
  loading,
  onRefresh,
  copiedId,
  onCopy,
  onClear,
  onClose,
  isZh,
}) {
  return (
    <div className="flex items-center space-x-2">
      <PauseScrollButton isPaused={isPaused} onTogglePause={onTogglePause} isZh={isZh} />
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className={ICON_BTN}
        aria-label={isZh ? '重新拉取最近历史日志' : 'Reload history logs'}
        title={isZh ? '重新拉取最近历史日志' : 'Reload history logs'}
      >
        <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
      </button>
      <button
        type="button"
        onClick={onCopy}
        className={ICON_BTN}
        aria-label={isZh ? '复制当前筛选日志' : 'Copy filtered logs'}
        title={isZh ? '复制当前筛选日志' : 'Copy filtered logs'}
      >
        {copiedId ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={onClear}
        className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/40 text-slate-300 hover:text-rose-300 border border-slate-700 hover:border-rose-800 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        aria-label={isZh ? '清空控制台屏幕' : 'Clear console screen'}
        title={isZh ? '清空控制台屏幕' : 'Clear console screen'}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label={isZh ? '关闭系统日志控制台' : 'Close system log console'}
          className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white border border-slate-700 transition cursor-pointer ml-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
