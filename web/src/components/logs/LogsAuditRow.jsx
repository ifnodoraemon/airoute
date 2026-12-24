import { requestConfirm } from '../../lib/confirmBus';
import { formatLogTime } from '../../lib/logFormatters';
import {
  CostDurationCells,
  ModelProviderCell,
  StatusActionsCell,
  TokenMetricCells,
  TraceSessionCell,
} from './LogsAuditRowCells';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

export default function LogsAuditRow({
  log, isAdmin, isZh, selected, copiedId,
  onToggleSelect, onOpenDetail, onCopy, onFilterTrace, onDeleteLog,
}) {
  const handleDeleteClick = async (e) => {
    e.stopPropagation();
    const ok = await requestConfirm({
      title: isZh ? '删除调用日志' : 'Delete request log',
      description: isZh ? '确认删除这条调用日志？' : 'Delete this request log?',
    });
    if (ok) onDeleteLog(log.id);
  };

  return (
    <tr
      onClick={() => onOpenDetail(log)}
      className="hover:bg-subtle/70 transition-colors duration-150 cursor-pointer group"
    >
      <td className="py-3 px-3 text-center border-b border-light/60" onClick={(e) => e.stopPropagation()}>
        {isAdmin && (
          <input
            type="checkbox"
            className={`rounded border-light text-brand-active accent-brand cursor-pointer ${FOCUS_RING}`}
            checked={selected}
            aria-label={isZh ? `选择日志 ${log.id}` : `Select log ${log.id}`}
            onChange={(e) => {
              e.stopPropagation();
              onToggleSelect(log.id, e.target.checked);
            }}
          />
        )}
      </td>
      <td className="py-3 px-3.5 text-secondary font-mono tabular-nums whitespace-nowrap border-b border-light/60 text-xs" title={log.created_at}>
        {log.created_at ? formatLogTime(log.created_at) : (isZh ? '刚刚' : 'Just now')}
      </td>
      <TraceSessionCell
        log={log}
        copiedId={copiedId}
        isZh={isZh}
        onCopy={onCopy}
        onFilterTrace={onFilterTrace}
      />
      <ModelProviderCell log={log} isZh={isZh} />
      <TokenMetricCells log={log} />
      <CostDurationCells log={log} isZh={isZh} />
      <StatusActionsCell
        log={log}
        isAdmin={isAdmin}
        isZh={isZh}
        onDeleteClick={handleDeleteClick}
      />
    </tr>
  );
}
