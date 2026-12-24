import { Trash2 } from 'lucide-react';
import { useLogsViewState } from '../hooks/useLogsViewState';
import SystemLogConsole from './SystemLogConsole';
import LogsHeaderToolbar from './logs/LogsHeaderToolbar';
import LogsFilterPanel from './logs/LogsFilterPanel';
import LogsActiveFiltersBar from './logs/LogsActiveFiltersBar';
import LogsAuditTable from './logs/LogsAuditTable';

export default function LogsView({
  sessionFilter,
  setSessionFilter,
  logFilter,
  setLogFilter,
  logFilters,
  logFacets = { models: [], channels: [] },
  setLogFilters,
  fetchLogs,
  logLoading,
  logError = '',
  handleClearLogs,
  timeRange,
  setTimeRange,
  customStartTime,
  setCustomStartTime,
  customEndTime,
  setCustomEndTime,
  selectedLogIds,
  setSelectedLogIds,
  handleBatchDeleteLogs,
  filteredLogs = [],
  logsLength = 0,
  logOffset = 0,
  logTotal = 0,
  onExportAll,
  logPageSize = 50,
  onLogPageChange,
  setActiveLogDetail,
  showToast,
  handleDeleteSingleLog,
  isAdmin = false,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  // SQL owns filtering and pagination; render the server page directly.
  const displayedLogs = filteredLogs;

  const state = useLogsViewState({
    sessionFilter,
    setSessionFilter,
    logFilter,
    setLogFilter,
    logFilters,
    logFacets,
    setLogFilters,
    fetchLogs,
    timeRange,
    setTimeRange,
    displayedLogs,
    onExportAll,
    showToast,
    isZh,
  });

  const handleFilterTrace = (traceId) => {
    setSessionFilter(traceId, 'trace_id');
    if (showToast) {
      showToast(isZh ? `已筛选 Trace: ${traceId}` : `Filtered Trace: ${traceId}`, 'info');
    }
  };

  return (
    <div className="space-y-4">
      <LogsHeaderToolbar
        isAdmin={isAdmin}
        isZh={isZh}
        logViewMode={state.logViewMode}
        setLogViewMode={state.setLogViewMode}
        logTotal={logTotal}
        displayedCount={displayedLogs.length}
        autoRefreshInterval={state.autoRefreshInterval}
        setAutoRefreshInterval={state.setAutoRefreshInterval}
        keyIdFilter={state.filters.key_id}
        onClearKeyFilter={() => state.setFilters({ key_id: '' })}
        sessionFilter={sessionFilter}
        correlationType={state.filters.correlation_type}
        setSessionFilter={setSessionFilter}
        logFilter={logFilter}
        setLogFilter={setLogFilter}
        fetchLogs={fetchLogs}
        logLoading={logLoading}
        showMoreFilters={state.showMoreFilters}
        setShowMoreFilters={state.setShowMoreFilters}
        activeFilterCount={state.activeFilterCount}
        menuOpen={state.menuOpen}
        setMenuOpen={state.setMenuOpen}
        exportProgress={state.exportProgress}
        handleExportCSV={state.handleExportCSV}
        handleClearLogs={handleClearLogs}
      />

      {state.logViewMode === 'system' ? (
        <SystemLogConsole
          lang={lang}
          showToast={showToast}
          initialTraceId={state.filters.correlation_type === 'trace_id' ? (sessionFilter || '') : ''}
        />
      ) : (
        <>
          {state.showMoreFilters && (
            <LogsFilterPanel
              isZh={isZh}
              timeRange={timeRange}
              setTimeRange={setTimeRange}
              customStartTime={customStartTime}
              setCustomStartTime={setCustomStartTime}
              customEndTime={customEndTime}
              setCustomEndTime={setCustomEndTime}
              fetchLogs={fetchLogs}
              displayedCount={displayedLogs.length}
              logTotal={logTotal}
              modelFilter={state.modelFilter}
              setModelFilter={state.setModelFilter}
              availableModels={state.availableModels}
              channelFilter={state.channelFilter}
              setChannelFilter={state.setChannelFilter}
              availableChannels={state.availableChannels}
              statusFilter={state.statusFilter}
              setStatusFilter={state.setStatusFilter}
              cacheFilter={state.cacheFilter}
              setCacheFilter={state.setCacheFilter}
              latencyFilter={state.latencyFilter}
              setLatencyFilter={state.setLatencyFilter}
            />
          )}

          {state.hasActiveFilters && (
            <LogsActiveFiltersBar
              isZh={isZh}
              totalActiveFilterCount={state.totalActiveFilterCount}
              modelFilter={state.modelFilter}
              setModelFilter={state.setModelFilter}
              channelFilter={state.channelFilter}
              setChannelFilter={state.setChannelFilter}
              statusFilter={state.statusFilter}
              setStatusFilter={state.setStatusFilter}
              cacheFilter={state.cacheFilter}
              setCacheFilter={state.setCacheFilter}
              latencyFilter={state.latencyFilter}
              setLatencyFilter={state.setLatencyFilter}
              timeRange={timeRange}
              setTimeRange={setTimeRange}
              logFilter={logFilter}
              setLogFilter={setLogFilter}
              sessionFilter={sessionFilter}
              correlationType={state.filters.correlation_type}
              setSessionFilter={setSessionFilter}
              onResetFilters={state.handleResetFilters}
            />
          )}

          {isAdmin && selectedLogIds.length > 0 && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-brand-selected border border-brand/30 px-5 py-3 rounded-xl animate-in fade-in gap-3">
              <div className="flex items-center space-x-2 text-xs font-semibold text-brand-active">
                <span>
                  {isZh
                    ? `已选中 ${selectedLogIds.length} 条调用日志`
                    : `Selected ${selectedLogIds.length} log entries`}
                </span>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleBatchDeleteLogs}
                  className="ui-btn ui-btn-danger ui-btn-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isZh ? '批量删除' : 'Batch Delete'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedLogIds([])}
                  className="ui-btn ui-btn-secondary ui-btn-sm"
                >
                  {isZh ? '取消选择' : 'Deselect All'}
                </button>
              </div>
            </div>
          )}

          <LogsAuditTable
            displayedLogs={displayedLogs}
            logsLength={logsLength}
            logOffset={logOffset}
            logTotal={logTotal}
            logPageSize={logPageSize}
            logLoading={logLoading}
            logError={logError}
            hasActiveFilters={state.hasActiveFilters}
            isAdmin={isAdmin}
            isZh={isZh}
            selectedLogIds={selectedLogIds}
            setSelectedLogIds={setSelectedLogIds}
            copiedId={state.copiedId}
            onCopy={state.copyWithFeedback}
            onFilterTrace={handleFilterTrace}
            onOpenDetail={setActiveLogDetail}
            onDeleteLog={handleDeleteSingleLog}
            fetchLogs={fetchLogs}
            onResetFilters={state.handleResetFilters}
            onLogPageChange={onLogPageChange}
          />
        </>
      )}
    </div>
  );
}
