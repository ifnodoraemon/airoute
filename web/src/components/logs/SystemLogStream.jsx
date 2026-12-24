import { Check, RefreshCw } from 'lucide-react';
import { VISIBLE_LOG_LIMIT } from '../../hooks/useSystemLogStream';
import { getLevelStyle, getCategoryBadge } from './SystemLogStyles';

function formatLogTime(timestamp) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    fractionalSecondDigits: 3,
  });
}

function getMessageColor(level) {
  if (level === 'ERROR') return 'text-rose-300 font-semibold';
  if (level === 'WARN') return 'text-amber-200';
  return 'text-slate-300';
}

function SystemLogRow({ log, isSelected, onToggleSelect, isZh }) {
  const catBadge = getCategoryBadge(log.category, isZh);
  const attrCount = log.attrs ? Object.keys(log.attrs).length : 0;

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onToggleSelect(log);
    }
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onToggleSelect(log)}
      onKeyDown={handleKeyDown}
      className={`pt-1 pb-1 px-2 rounded hover:bg-slate-800/60 transition cursor-pointer flex items-start gap-2.5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand/60 ${
        isSelected ? 'bg-brand/20 border border-brand/40' : ''
      }`}
    >
      <span className="text-slate-500 shrink-0 tabular-nums">{formatLogTime(log.timestamp)}</span>

      <span className={`px-1.5 py-0.2 rounded text-[10px] font-bold border shrink-0 ${getLevelStyle(log.level)}`}>
        {log.level}
      </span>

      <span className={`px-1.5 py-0.2 rounded text-[10px] border shrink-0 ${catBadge.color}`}>
        {catBadge.label}
      </span>

      {log.trace_id && (
        <span className="text-sky-300 bg-sky-950/50 border border-sky-800/50 px-1 rounded text-[10px] shrink-0 font-mono">
          #{log.trace_id.slice(-8)}
        </span>
      )}

      <span className={`flex-1 break-all ${getMessageColor(log.level)}`}>{log.message}</span>

      {attrCount > 0 && (
        <span className="text-[10px] text-slate-400 bg-slate-900 px-1.5 py-0.5 rounded border border-slate-800 shrink-0 tabular-nums">
          {attrCount} attrs
        </span>
      )}
    </div>
  );
}

export default function SystemLogStream({
  containerRef,
  onScroll,
  loading,
  totalCount,
  filteredCount,
  visibleLogs,
  selectedLog,
  onSelectLog,
  isZh,
}) {
  const handleToggleSelect = (log) => {
    onSelectLog(selectedLog?.id === log.id ? null : log);
  };

  return (
    <div
      ref={containerRef}
      onScroll={onScroll}
      className="flex-1 overflow-y-auto p-4 space-y-1 divide-y divide-slate-800/30 font-mono text-[11px] leading-relaxed select-text"
    >
      {filteredCount > VISIBLE_LOG_LIMIT && (
        <div className="sticky top-0 z-10 -mt-1 mb-1 bg-code-bg/95 px-2 py-1 text-[10px] font-sans text-slate-400 border-b border-slate-800/60 tabular-nums">
          {isZh
            ? `仅渲染最近 ${VISIBLE_LOG_LIMIT} 条（筛选命中 ${filteredCount} 条）`
            : `Rendering the latest ${VISIBLE_LOG_LIMIT} of ${filteredCount} matches`}
        </div>
      )}

      {loading && totalCount === 0 ? (
        <div className="h-full flex items-center justify-center text-slate-400 space-x-2">
          <RefreshCw className="w-4 h-4 animate-spin text-blue-400" />
          <span>{isZh ? '正在拉取网关系统日志...' : 'Connecting to gateway system logs...'}</span>
        </div>
      ) : filteredCount === 0 ? (
        <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-1 p-8 text-center">
          <Check className="w-6 h-6 text-emerald-500 mb-1" />
          <span className="font-sans font-medium text-slate-300">
            {isZh ? '当前筛选条件下暂无日志' : 'No logs match current filter criteria'}
          </span>
          <span className="text-xs text-slate-500 font-sans">
            {isZh ? '若发生上游报错或熔断跳闸将在此实时输出' : 'Errors and breaker triggers will stream here live'}
          </span>
        </div>
      ) : (
        visibleLogs.map((log) => (
          <SystemLogRow
            key={log.id}
            log={log}
            isSelected={selectedLog?.id === log.id}
            onToggleSelect={handleToggleSelect}
            isZh={isZh}
          />
        ))
      )}
    </div>
  );
}
