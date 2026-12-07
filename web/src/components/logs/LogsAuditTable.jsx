import { AlertTriangle, FilterX, History, RefreshCw, RotateCcw } from 'lucide-react';
import LogsAuditRow from './LogsAuditRow';

const STICKY_TH = 'sticky top-0 z-20 bg-subtle border-b border-light';
const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function LogsEmptyState({ logLoading, logError, hasActiveFilters, isZh, fetchLogs, onResetFilters }) {
  return (
    <tr>
      <td colSpan="11" className="py-12 text-center font-sans">
        <div className="flex flex-col items-center justify-center space-y-2">
          {logLoading ? (
            <>
              <RefreshCw className="w-8 h-8 text-secondary/50 stroke-1 animate-spin" />
              <span className="ui-meta font-medium">
                {isZh ? '正在加载审计日志…' : 'Loading audit logs…'}
              </span>
            </>
          ) : logError ? (
            <>
              <AlertTriangle className="w-8 h-8 text-rose-500 stroke-1" />
              <span className="ui-meta font-medium">
                {isZh ? '审计日志加载失败' : 'Failed to load audit logs'}
              </span>
              <span className="ui-meta max-w-md break-words">{logError}</span>
              <button
                type="button"
                onClick={() => fetchLogs()}
                className="ui-btn ui-btn-secondary ui-btn-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isZh ? '重试' : 'Retry'}</span>
              </button>
            </>
          ) : hasActiveFilters ? (
            <>
              <FilterX className="w-8 h-8 text-secondary/50 stroke-1" />
              <span className="ui-meta font-medium">
                {isZh ? '没有日志匹配当前筛选条件' : 'No logs match the current filters'}
              </span>
              <span className="ui-meta">
                {isZh ? '试着放宽条件，或清除筛选后重新查看全部日志。' : 'Loosen the conditions, or clear the filters to see every log again.'}
              </span>
              <button
                type="button"
                onClick={onResetFilters}
                className="ui-btn ui-btn-secondary ui-btn-sm"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{isZh ? '清除筛选' : 'Clear filters'}</span>
              </button>
            </>
          ) : (
            <>
              <History className="w-8 h-8 text-secondary/50 stroke-1" />
              <span className="ui-meta font-medium">
                {isZh ? '暂无审计调用日志' : 'No audit logs yet'}
              </span>
              <span className="ui-meta">
                {isZh ? '发起一次对话请求后，这里会出现对应的链路记录。' : 'Trace records will appear here after the first chat request.'}
              </span>
              <button
                type="button"
                onClick={() => fetchLogs()}
                disabled={logLoading}
                className="ui-btn ui-btn-secondary ui-btn-sm"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-secondary ${logLoading ? 'animate-spin' : ''}`} />
                <span>{isZh ? '刷新' : 'Refresh'}</span>
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
}

export default function LogsAuditTable({
  displayedLogs,
  logsLength,
  logOffset,
  logTotal,
  logPageSize,
  logLoading,
  logError,
  hasActiveFilters,
  isAdmin,
  isZh,
  selectedLogIds,
  setSelectedLogIds,
  copiedId,
  onCopy,
  onFilterTrace,
  onOpenDetail,
  onDeleteLog,
  fetchLogs,
  onResetFilters,
  onLogPageChange,
}) {
  const allSelected = displayedLogs.length > 0 && selectedLogIds.length === displayedLogs.length;
  const nextDisabled =
    logLoading || (logTotal > 0 ? logOffset + logPageSize >= logTotal : logsLength < logPageSize);

  const handleToggleRow = (id, checked) => {
    setSelectedLogIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  return (
    <div className="ui-card overflow-hidden flex flex-col">
      <div className="overflow-auto max-h-[calc(100vh-320px)]">
        <table className="w-full text-left border-collapse min-w-[1080px]">
          <thead className="sticky top-0 z-20 shadow-2xs">
            <tr className={`text-secondary text-[11px] font-semibold ${isZh ? '' : 'uppercase tracking-wider'}`}>
              <th className={`py-3 px-3 w-10 text-center ${STICKY_TH}`}>
                {isAdmin && (
                  <input
                    type="checkbox"
                    className={`rounded border-light text-brand-active accent-brand cursor-pointer ${FOCUS_RING}`}
                    checked={allSelected}
                    aria-label={isZh ? '全选本页日志' : 'Select all logs on page'}
                    onChange={(e) => {
                      setSelectedLogIds(e.target.checked ? displayedLogs.map((l) => l.id) : []);
                    }}
                  />
                )}
              </th>
              <th className={`py-3 px-3 ${STICKY_TH}`}>{isZh ? '时间' : 'Time'}</th>
              <th className={`py-3 px-3 ${STICKY_TH}`}>{isZh ? '链路 / Trace' : 'Trace / Session'}</th>
              <th className={`py-3 px-3 ${STICKY_TH}`}>{isZh ? '模型 / 渠道' : 'Model / Provider'}</th>
              <th className={`py-3 px-2 text-right w-20 min-w-[65px] ${STICKY_TH}`} title={isZh ? '未缓存输入 Prompt Token' : 'Uncached prompt tokens'}>{isZh ? '输入' : 'Input'}</th>
              <th className={`py-3 px-2 text-right w-20 min-w-[65px] ${STICKY_TH}`} title={isZh ? '模型输出 Completion Token' : 'Completion tokens'}>{isZh ? '输出' : 'Output'}</th>
              <th className={`py-3 px-2 text-right w-18 min-w-[60px] ${STICKY_TH}`} title={isZh ? '前缀缓存命中 Token' : 'Cached prefix tokens'}>{isZh ? '缓存' : 'Cached'}</th>
              <th className={`py-3 px-2 text-right w-20 min-w-[65px] ${STICKY_TH}`} title={isZh ? '生成速率 (Tokens/秒)' : 'Tokens per second'}>TPS</th>
              <th className={`py-3 px-2 text-right w-20 min-w-[65px] ${STICKY_TH}`}>{isZh ? '费用' : 'Cost'}</th>
              <th className={`py-3 px-2 text-right w-24 min-w-[80px] ${STICKY_TH}`}>{isZh ? '耗时 / TTFT' : 'Duration / TTFT'}</th>
              <th className={`py-3 px-2.5 text-right w-24 min-w-[85px] ${STICKY_TH}`}>{isZh ? '状态 / 操作' : 'Status / Action'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light/60 text-[13px]">
            {displayedLogs.map((log) => (
              <LogsAuditRow
                key={log.id}
                log={log}
                isAdmin={isAdmin}
                isZh={isZh}
                selected={selectedLogIds.includes(log.id)}
                copiedId={copiedId}
                onToggleSelect={handleToggleRow}
                onOpenDetail={onOpenDetail}
                onCopy={onCopy}
                onFilterTrace={onFilterTrace}
                onDeleteLog={onDeleteLog}
              />
            ))}
            {displayedLogs.length === 0 && (
              <LogsEmptyState
                logLoading={logLoading}
                logError={logError}
                hasActiveFilters={hasActiveFilters}
                isZh={isZh}
                fetchLogs={fetchLogs}
                onResetFilters={onResetFilters}
              />
            )}
          </tbody>
        </table>
      </div>

      {/* Server-side pagination */}
      <div className="flex items-center justify-between p-4 border-t border-light">
        <span className="text-xs text-secondary font-mono tabular-nums">
          {isZh
            ? `第 ${Math.floor(logOffset / logPageSize) + 1} 页 · 本页 ${displayedLogs.length} 条${logTotal > 0 ? ` · 筛选结果共 ${logTotal} 条` : ''}`
            : `Page ${Math.floor(logOffset / logPageSize) + 1} · ${displayedLogs.length} shown${logTotal > 0 ? ` · ${logTotal} matching` : ''}`}
          {displayedLogs.length < logsLength ? (isZh ? ` (筛选后 / 累计 ${logsLength})` : ` (filtered / total ${logsLength})`) : ''}
        </span>
        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => onLogPageChange(logOffset - logPageSize)}
            disabled={logLoading || logOffset <= 0}
            className="ui-btn ui-btn-secondary ui-btn-sm"
          >
            {isZh ? '上一页' : 'Previous'}
          </button>
          <button
            type="button"
            onClick={() => onLogPageChange(logOffset + logPageSize)}
            disabled={nextDisabled}
            className="ui-btn ui-btn-secondary ui-btn-sm"
          >
            {isZh ? '下一页' : 'Next'}
          </button>
        </div>
      </div>
    </div>
  );
}
