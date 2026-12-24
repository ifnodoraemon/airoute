import { Trash2 } from 'lucide-react';
import SystemLogConsole from './SystemLogConsole';
import LogsFilterPanel from './logs/LogsFilterPanel';
import LogsActiveFiltersBar from './logs/LogsActiveFiltersBar';
import LogsAuditTable from './logs/LogsAuditTable';

function LogsSelectionBar({ selectedLogIds, handleBatchDeleteLogs, setSelectedLogIds, isZh }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-brand-selected border border-brand/30 px-5 py-3 rounded-xl animate-in fade-in gap-3">
      <div className="flex items-center space-x-2 text-xs font-semibold text-brand-active">
        <span>
          {isZh ? `已选中 ${selectedLogIds.length} 条调用日志` : `Selected ${selectedLogIds.length} log entries`}
        </span>
      </div>
      <div className="flex items-center space-x-2">
        <button type="button" onClick={handleBatchDeleteLogs} className="ui-btn ui-btn-danger ui-btn-sm">
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isZh ? '批量删除' : 'Batch Delete'}</span>
        </button>
        <button type="button" onClick={() => setSelectedLogIds([])} className="ui-btn ui-btn-secondary ui-btn-sm">
          {isZh ? '取消选择' : 'Deselect All'}
        </button>
      </div>
    </div>
  );
}

function LogsFiltersSection({ viewProps, state, displayedCount, isZh }) {
  const {
    sessionFilter, setSessionFilter, logFilter, setLogFilter, fetchLogs, timeRange, setTimeRange,
    customStartTime, setCustomStartTime, customEndTime, setCustomEndTime, logTotal = 0,
  } = viewProps;
  return (
    <>
      {state.showMoreFilters && (
        <LogsFilterPanel
          isZh={isZh} timeRange={timeRange} setTimeRange={setTimeRange}
          customStartTime={customStartTime} setCustomStartTime={setCustomStartTime}
          customEndTime={customEndTime} setCustomEndTime={setCustomEndTime}
          fetchLogs={fetchLogs} displayedCount={displayedCount} logTotal={logTotal}
          modelFilter={state.modelFilter} setModelFilter={state.setModelFilter} availableModels={state.availableModels}
          channelFilter={state.channelFilter} setChannelFilter={state.setChannelFilter} availableChannels={state.availableChannels}
          statusFilter={state.statusFilter} setStatusFilter={state.setStatusFilter}
          cacheFilter={state.cacheFilter} setCacheFilter={state.setCacheFilter}
          latencyFilter={state.latencyFilter} setLatencyFilter={state.setLatencyFilter}
        />
      )}
      {state.hasActiveFilters && (
        <LogsActiveFiltersBar
          isZh={isZh} totalActiveFilterCount={state.totalActiveFilterCount}
          modelFilter={state.modelFilter} setModelFilter={state.setModelFilter}
          channelFilter={state.channelFilter} setChannelFilter={state.setChannelFilter}
          statusFilter={state.statusFilter} setStatusFilter={state.setStatusFilter}
          cacheFilter={state.cacheFilter} setCacheFilter={state.setCacheFilter}
          latencyFilter={state.latencyFilter} setLatencyFilter={state.setLatencyFilter}
          timeRange={timeRange} setTimeRange={setTimeRange} logFilter={logFilter} setLogFilter={setLogFilter}
          sessionFilter={sessionFilter} correlationType={state.filters.correlation_type}
          setSessionFilter={setSessionFilter} onResetFilters={state.handleResetFilters}
        />
      )}
    </>
  );
}

export function LogsViewContent({ viewProps, state, displayedLogs, handleFilterTrace, isZh }) {
  const {
    sessionFilter, fetchLogs, logLoading, logError = '', selectedLogIds, setSelectedLogIds,
    handleBatchDeleteLogs, logsLength = 0, logOffset = 0, logTotal = 0, logPageSize = 50,
    onLogPageChange, setActiveLogDetail, showToast, handleDeleteSingleLog, isAdmin = false, lang = 'zh',
  } = viewProps;

  if (state.logViewMode === 'system') {
    return (
      <SystemLogConsole
        lang={lang}
        showToast={showToast}
        initialTraceId={state.filters.correlation_type === 'trace_id' ? (sessionFilter || '') : ''}
      />
    );
  }

  return (
    <>
      <LogsFiltersSection viewProps={viewProps} state={state} displayedCount={displayedLogs.length} isZh={isZh} />
      {isAdmin && selectedLogIds.length > 0 && (
        <LogsSelectionBar
          selectedLogIds={selectedLogIds} handleBatchDeleteLogs={handleBatchDeleteLogs}
          setSelectedLogIds={setSelectedLogIds} isZh={isZh}
        />
      )}
      <LogsAuditTable
        displayedLogs={displayedLogs} logsLength={logsLength} logOffset={logOffset} logTotal={logTotal}
        logPageSize={logPageSize} logLoading={logLoading} logError={logError}
        hasActiveFilters={state.hasActiveFilters} isAdmin={isAdmin} isZh={isZh}
        selectedLogIds={selectedLogIds} setSelectedLogIds={setSelectedLogIds} copiedId={state.copiedId}
        onCopy={state.copyWithFeedback} onFilterTrace={handleFilterTrace} onOpenDetail={setActiveLogDetail}
        onDeleteLog={handleDeleteSingleLog} fetchLogs={fetchLogs} onResetFilters={state.handleResetFilters}
        onLogPageChange={onLogPageChange}
      />
    </>
  );
}
