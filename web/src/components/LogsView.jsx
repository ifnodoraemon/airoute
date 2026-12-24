import { useLogsViewState } from '../hooks/useLogsViewState';
import LogsHeaderToolbar from './logs/LogsHeaderToolbar';
import { LogsViewContent } from './LogsViewContent';

export default function LogsView(props) {
  const {
    sessionFilter, setSessionFilter, logFilter, setLogFilter, logFilters,
    logFacets = { models: [], channels: [] }, setLogFilters, fetchLogs, logLoading,
    handleClearLogs, timeRange, setTimeRange, filteredLogs = [], logTotal = 0,
    onExportAll, showToast, isAdmin = false, lang = 'zh',
  } = props;
  const isZh = lang === 'zh';
  // SQL owns filtering and pagination; render the server page directly.
  const displayedLogs = filteredLogs;
  const state = useLogsViewState({
    sessionFilter, setSessionFilter, logFilter, setLogFilter, logFilters, logFacets,
    setLogFilters, fetchLogs, timeRange, setTimeRange, displayedLogs, onExportAll, showToast, isZh,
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
        isAdmin={isAdmin} isZh={isZh} logViewMode={state.logViewMode} setLogViewMode={state.setLogViewMode}
        logTotal={logTotal} displayedCount={displayedLogs.length}
        autoRefreshInterval={state.autoRefreshInterval} setAutoRefreshInterval={state.setAutoRefreshInterval}
        keyIdFilter={state.filters.key_id} onClearKeyFilter={() => state.setFilters({ key_id: '' })}
        sessionFilter={sessionFilter} correlationType={state.filters.correlation_type}
        setSessionFilter={setSessionFilter} logFilter={logFilter} setLogFilter={setLogFilter}
        fetchLogs={fetchLogs} logLoading={logLoading} showMoreFilters={state.showMoreFilters}
        setShowMoreFilters={state.setShowMoreFilters} activeFilterCount={state.activeFilterCount}
        menuOpen={state.menuOpen} setMenuOpen={state.setMenuOpen} exportProgress={state.exportProgress}
        handleExportCSV={state.handleExportCSV} handleClearLogs={handleClearLogs}
      />
      <LogsViewContent
        viewProps={props}
        state={state}
        displayedLogs={displayedLogs}
        handleFilterTrace={handleFilterTrace}
        isZh={isZh}
      />
    </div>
  );
}
