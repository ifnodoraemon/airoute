import {
  ChevronDown,
  FileSpreadsheet,
  History,
  MoreHorizontal,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import { correlationFilterLabel } from '../../lib/logsQueryParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function OverflowActionsMenu({
  menuOpen,
  setMenuOpen,
  autoRefreshInterval,
  setAutoRefreshInterval,
  exportProgress,
  handleExportCSV,
  handleClearLogs,
  isAdmin,
  isZh,
}) {
  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => setMenuOpen((v) => !v)}
        aria-haspopup="true"
        aria-expanded={menuOpen}
        aria-label={isZh ? '更多操作' : 'More actions'}
        className={`ui-icon-btn border border-light bg-surface shadow-2xs ${FOCUS_RING}`}
        title={isZh ? '更多操作' : 'More actions'}
      >
        <MoreHorizontal className="w-4 h-4" />
      </button>

      {menuOpen && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setMenuOpen(false)} />
          <div className="ui-menu min-w-[230px]">
            <div className="px-2.5 py-1.5">
              <label htmlFor="logs-auto-refresh" className="block mb-1 text-xs font-medium text-secondary">
                {isZh ? '自动刷新频率' : 'Auto-refresh'}
              </label>
              <select
                id="logs-auto-refresh"
                value={autoRefreshInterval}
                onChange={(e) => setAutoRefreshInterval(Number(e.target.value))}
                className="ui-field ui-field-sm cursor-pointer"
                title={isZh ? '选择自动刷新频率' : 'Select refresh interval'}
              >
                <option value={0}>{isZh ? '暂停自动刷新' : 'Pause Auto-Refresh'}</option>
                <option value={5}>{isZh ? '每 5 秒刷新' : 'Every 5s'}</option>
                <option value={10}>{isZh ? '每 10 秒刷新' : 'Every 10s'}</option>
                <option value={30}>{isZh ? '每 30 秒刷新' : 'Every 30s'}</option>
              </select>
            </div>

            <div className="my-1 border-t border-light" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                handleExportCSV();
              }}
              disabled={Boolean(exportProgress)}
              className="ui-menu-item disabled:opacity-60 disabled:cursor-not-allowed"
              title={isZh ? '导出当前筛选结果为 CSV 审计报表' : 'Export current filtered results as CSV'}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-secondary" />
              <span>
                {exportProgress
                  ? isZh
                    ? `导出中 ${exportProgress.collected}${exportProgress.maxRows ? ` / ${exportProgress.maxRows}` : ''}…`
                    : `Exporting ${exportProgress.collected}${exportProgress.maxRows ? ` / ${exportProgress.maxRows}` : ''}…`
                  : isZh
                    ? '导出 CSV 报表'
                    : 'Export CSV'}
              </span>
            </button>

            <div className="my-1 border-t border-light" />

            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  handleClearLogs();
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer ${FOCUS_RING}`}
                title={isZh ? '清空全部审计调用日志（需确认）' : 'Clear all audit logs (ask for confirmation)'}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isZh ? '清空全部日志' : 'Clear all logs'}</span>
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default function LogsHeaderToolbar({
  isAdmin,
  isZh,
  logViewMode,
  setLogViewMode,
  logTotal,
  displayedCount,
  autoRefreshInterval,
  setAutoRefreshInterval,
  keyIdFilter,
  onClearKeyFilter,
  sessionFilter,
  correlationType = 'session_id',
  setSessionFilter,
  logFilter,
  setLogFilter,
  fetchLogs,
  logLoading,
  showMoreFilters,
  setShowMoreFilters,
  activeFilterCount,
  menuOpen,
  setMenuOpen,
  exportProgress,
  handleExportCSV,
  handleClearLogs,
}) {
  return (
    <>
      {/* Header and mode switcher */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <div className="flex items-center space-x-3">
            <h1 className="ui-page-title">
              {isZh ? '对话审计与请求日志' : 'Audit Logs & Traces'}
            </h1>
            {logViewMode === 'inference' && autoRefreshInterval > 0 && (
              <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-full text-xs font-mono tabular-nums font-medium bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                <span>{autoRefreshInterval}s {isZh ? '轮询中' : 'polling'}</span>
              </span>
            )}
          </div>
          <p className="ui-page-subtitle mt-1">
            {isZh
              ? 'Trace、Token 计量与审计留存'
              : 'Trace, token metering and audit logs'}
          </p>
        </div>

        {isAdmin && (
          <div className="flex items-center space-x-1 p-1 bg-subtle rounded-xl border border-light shrink-0">
            <button
              type="button"
              onClick={() => setLogViewMode('inference')}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${FOCUS_RING} ${
                logViewMode === 'inference'
                  ? 'bg-surface text-brand-active shadow-2xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <History className="w-3.5 h-3.5 text-brand-active" />
              <span>{isZh ? '业务调用审计流水' : 'Inference Logs'}</span>
              <span className="text-[10px] px-1.5 py-0.2 rounded-full font-mono tabular-nums bg-page border border-light text-primary">
                {logTotal || displayedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setLogViewMode('system')}
              className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer ${FOCUS_RING} ${
                logViewMode === 'system'
                  ? 'bg-surface text-brand-active shadow-2xs'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-500" />
              <span>{isZh ? '网关内核运行日志' : 'Gateway System Logs'}</span>
              <span className="flex h-1.5 w-1.5 relative">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-500" />
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Primary controls for inference log mode */}
      {logViewMode === 'inference' && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
            {keyIdFilter && (
              <div className="ui-meta flex items-center gap-2">
                <span>{isZh ? '密钥' : 'Key'} #{keyIdFilter}</span>
                <button
                  type="button"
                  className="ui-icon-btn"
                  aria-label={isZh ? '清除密钥筛选' : 'Clear key filter'}
                  title={isZh ? '清除密钥筛选' : 'Clear key filter'}
                  onClick={onClearKeyFilter}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {sessionFilter && (
              <div className="flex items-center space-x-2 px-3 py-1.5 rounded-lg bg-brand-selected border border-brand/30 text-xs text-brand-active animate-in fade-in">
                <span className="text-xs text-secondary">{isZh ? '已锁定' : 'Locked'} {correlationFilterLabel(correlationType, isZh)}:</span>
                <span className="font-mono font-semibold max-w-[140px] truncate">{sessionFilter}</span>
                <button
                  type="button"
                  onClick={() => setSessionFilter('')}
                  className={`hover:text-rose-500 ml-1 transition cursor-pointer inline-flex items-center rounded ${FOCUS_RING}`}
                  aria-label={isZh ? '清除筛选' : 'Clear filter'}
                  title={isZh ? '清除筛选' : 'Clear filter'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <div className="relative flex-1 min-w-[180px] sm:w-64">
              <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-2.5" />
              <input
                type="text"
                value={logFilter}
                onChange={(e) => setLogFilter(e.target.value)}
                placeholder={isZh ? '筛选 Trace / 会话 / 模型 / 渠道...' : 'Filter trace, session, model, channel...'}
                className="ui-field ui-field-sm pl-9"
              />
            </div>

            <button
              type="button"
              onClick={() => fetchLogs()}
              disabled={logLoading}
              className="ui-btn ui-btn-secondary ui-btn-sm shrink-0"
              title={isZh ? '立即刷新日志' : 'Refresh logs now'}
            >
              <RefreshCw className={`w-3.5 h-3.5 text-secondary ${logLoading ? 'animate-spin' : ''}`} />
              <span>{isZh ? '刷新' : 'Refresh'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowMoreFilters((v) => !v)}
              aria-expanded={showMoreFilters}
              className={`ui-btn ui-btn-secondary ui-btn-sm shrink-0 ${
                showMoreFilters || activeFilterCount > 0
                  ? 'border-brand/40 text-brand-active bg-brand-selected/70'
                  : ''
              }`}
              title={isZh ? '时间跨度、模型、渠道、状态、缓存与耗时筛选' : 'Time range, model, channel, status, cache and latency filters'}
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-secondary" />
              <span>{isZh ? '更多筛选' : 'More filters'}</span>
              {activeFilterCount > 0 && (
                <span className="rounded-full bg-brand/15 text-brand-active px-1.5 text-xs font-mono tabular-nums font-semibold">
                  {activeFilterCount}
                </span>
              )}
              <ChevronDown className={`w-3.5 h-3.5 text-secondary transition-transform ${showMoreFilters ? 'rotate-180' : ''}`} />
            </button>

            <OverflowActionsMenu
              menuOpen={menuOpen}
              setMenuOpen={setMenuOpen}
              autoRefreshInterval={autoRefreshInterval}
              setAutoRefreshInterval={setAutoRefreshInterval}
              exportProgress={exportProgress}
              handleExportCSV={handleExportCSV}
              handleClearLogs={handleClearLogs}
              isAdmin={isAdmin}
              isZh={isZh}
            />
          </div>
        </div>
      )}
    </>
  );
}
