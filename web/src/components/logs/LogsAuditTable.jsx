import LogsAuditRow from './LogsAuditRow';
import {
  LogsAuditPagination,
  LogsAuditTableHeader,
  LogsEmptyState,
} from './LogsAuditTableParts';

function LogsAuditTableBody({
  displayedLogs, selectedLogIds, isAdmin, isZh, copiedId,
  logLoading, logError, hasActiveFilters,
  onToggleRow, onOpenDetail, onCopy, onFilterTrace, onDeleteLog, fetchLogs, onResetFilters,
}) {
  return (
    <tbody className="divide-y divide-light/60 text-[13px]">
      {displayedLogs.map((log) => (
        <LogsAuditRow
          key={log.id}
          log={log}
          isAdmin={isAdmin}
          isZh={isZh}
          selected={selectedLogIds.includes(log.id)}
          copiedId={copiedId}
          onToggleSelect={onToggleRow}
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
  );
}

export default function LogsAuditTable(props) {
  const {
    displayedLogs, logsLength, logOffset, logTotal, logPageSize,
    logLoading, isAdmin, isZh, selectedLogIds, setSelectedLogIds, onLogPageChange,
  } = props;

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
          <LogsAuditTableHeader
            isAdmin={isAdmin}
            isZh={isZh}
            allSelected={allSelected}
            displayedLogs={displayedLogs}
            setSelectedLogIds={setSelectedLogIds}
          />
          <LogsAuditTableBody {...props} onToggleRow={handleToggleRow} />
        </table>
      </div>

      {/* Server-side pagination */}
      <LogsAuditPagination
        isZh={isZh}
        logOffset={logOffset}
        logPageSize={logPageSize}
        displayedCount={displayedLogs.length}
        logTotal={logTotal}
        logsLength={logsLength}
        logLoading={logLoading}
        nextDisabled={nextDisabled}
        onLogPageChange={onLogPageChange}
      />
    </div>
  );
}
