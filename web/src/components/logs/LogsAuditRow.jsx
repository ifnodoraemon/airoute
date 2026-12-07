import { Check, Copy, Search, Trash2 } from 'lucide-react';
import { requestConfirm } from '../../lib/confirmBus';
import {
  formatDuration,
  formatLogTime,
  getLogTPS,
  getUncachedPrompt,
} from '../../lib/logFormatters';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function durationTone(durationMs) {
  if (durationMs < 500) return 'text-emerald-600 dark:text-emerald-400';
  if (durationMs < 2000) return 'text-amber-600 dark:text-amber-400';
  return 'text-rose-600 dark:text-rose-400';
}

function statusBadgeTone(isError, statusCode) {
  if (!isError) {
    return 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20';
  }
  if (statusCode < 500) {
    return 'bg-amber-500/10 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-500/20';
  }
  return 'bg-rose-500/10 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-500/20';
}

export default function LogsAuditRow({
  log,
  isAdmin,
  isZh,
  selected,
  copiedId,
  onToggleSelect,
  onOpenDetail,
  onCopy,
  onFilterTrace,
  onDeleteLog,
}) {
  const isError = (log.status_code && log.status_code >= 400) || !!log.error_message;
  const uncachedPrompt = getUncachedPrompt(log);
  const tps = getLogTPS(log);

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
      {/* 1. Checkbox */}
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

      {/* 2. Request time */}
      <td className="py-3 px-3.5 text-secondary font-mono tabular-nums whitespace-nowrap border-b border-light/60 text-xs" title={log.created_at}>
        {log.created_at ? formatLogTime(log.created_at) : (isZh ? '刚刚' : 'Just now')}
      </td>

      {/* 3. Trace / Session / Chat */}
      <td className="py-3 px-3.5 font-mono tabular-nums text-xs border-b border-light/60">
        <div className="flex items-center space-x-1.5">
          <span className="text-primary truncate max-w-[120px] font-medium" title={log.trace_id}>
            {log.trace_id ? log.trace_id : <span className="text-secondary font-sans">-</span>}
          </span>
          {log.trace_id && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCopy(log.trace_id, 'Trace ID');
                }}
                className={`p-1 hover:bg-subtle rounded-md text-secondary hover:text-primary transition-colors cursor-pointer ${FOCUS_RING}`}
                title={isZh ? '复制 Trace ID' : 'Copy Trace ID'}
                aria-label={isZh ? '复制 Trace ID' : 'Copy Trace ID'}
              >
                {copiedId === log.trace_id ? (
                  <Check className="w-3 h-3 text-emerald-500" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onFilterTrace(log.trace_id);
                }}
                className={`p-1 hover:bg-subtle rounded-md text-secondary hover:text-brand-active transition-colors cursor-pointer ${FOCUS_RING}`}
                title={isZh ? '按 Trace ID 快速过滤' : 'Quick filter by Trace ID'}
                aria-label={isZh ? '按 Trace ID 快速过滤' : 'Quick filter by Trace ID'}
              >
                <Search className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
        {log.session_id && (
          <div className="flex items-center space-x-1 mt-0.5">
            <span
              className="text-xs text-secondary truncate max-w-[110px]"
              title={isZh ? `会话: ${log.session_id}` : `Session: ${log.session_id}`}
            >
              {isZh ? '会话:' : 'Session:'} {log.session_id}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onCopy(log.session_id, isZh ? '会话 ID' : 'Session ID');
              }}
              className={`text-secondary hover:text-primary cursor-pointer rounded ${FOCUS_RING}`}
              title={isZh ? '复制会话 ID' : 'Copy Session ID'}
              aria-label={isZh ? '复制会话 ID' : 'Copy Session ID'}
            >
              <Copy className="w-2.5 h-2.5" />
            </button>
          </div>
        )}
        {log.chat_id && (
          <span
            className="block text-xs text-secondary truncate max-w-[120px]"
            title={isZh ? `对话: ${log.chat_id}` : `Chat: ${log.chat_id}`}
          >
            {isZh ? '对话:' : 'Chat:'} {log.chat_id}
          </span>
        )}
      </td>

      {/* 4. Model / Provider */}
      <td className="py-3 px-3.5 text-xs border-b border-light/60">
        <span
          className="px-2 py-0.5 bg-subtle text-primary rounded-md max-w-[140px] inline-block truncate align-middle font-mono font-medium border border-light"
          title={log.model}
        >
          {log.model || '-'}
        </span>
        {log.channel && (
          <div className="text-xs text-secondary font-mono mt-0.5 truncate max-w-[140px]">
            {isZh ? '渠道:' : 'Provider:'} {log.channel}
          </div>
        )}
        {log.channel_trail && (
          <p className="mt-1 text-[11px] text-brand-active" title={log.channel_trail}>
            {isZh ? '含重试 / 切换轨迹' : 'Retry / failover path recorded'}
          </p>
        )}
      </td>

      {/* 5. Uncached prompt */}
      <td className="py-3 px-2 text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap border-b border-light/60">
        {uncachedPrompt.toLocaleString()}
      </td>

      {/* 6. Completion */}
      <td className="py-3 px-2 text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap border-b border-light/60">
        {(log.completion_tokens || 0).toLocaleString()}
      </td>

      {/* 7. Cached */}
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        {(log.cached_tokens || 0) > 0 ? (
          <span className="text-amber-600 dark:text-amber-400 font-medium">
            {(log.cached_tokens || 0).toLocaleString()}
          </span>
        ) : (
          <span className="text-secondary">-</span>
        )}
      </td>

      {/* 8. TPS */}
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        {tps !== '-' ? (
          <div className="flex items-center justify-end space-x-0.5 font-semibold">
            <span className="text-brand-active">{tps}</span>
            <span className="text-xs text-secondary font-normal">tok/s</span>
          </div>
        ) : (
          <span className="text-secondary">-</span>
        )}
      </td>

      {/* 9. Cost */}
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        <div className="flex items-center justify-end space-x-1">
          <span className="font-semibold text-primary">
            ¥{(log.cost || 0).toFixed(4)}
          </span>
          {log.is_off_peak && (
            <span
              className="px-1.5 py-0.2 rounded text-xs font-medium bg-subtle text-secondary border border-light"
              title={`Off-peak ${(log.off_peak_discount || 0.5) * 100}%`}
            >
              {isZh ? '闲' : 'Off'}
            </span>
          )}
        </div>
      </td>

      {/* 10. Duration / TTFT */}
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        <div className={`font-semibold ${durationTone(log.duration_ms || 0)}`}>
          {formatDuration(log.duration_ms ?? 0)}
        </div>
        <div className="text-xs font-mono text-secondary">
          TTFT: {(log.ttft_ms || 0) > 0 ? formatDuration(log.ttft_ms) : '-'}
        </div>
      </td>

      {/* 11. Status & actions */}
      <td className="py-3 px-2.5 text-right space-x-1.5 whitespace-nowrap border-b border-light/60">
        <span className={`px-2 py-0.5 rounded-full text-xs font-mono tabular-nums font-medium ${statusBadgeTone(isError, log.status_code || 200)}`}>
          {log.status_code || 200}
        </span>
        {log.error_message && (
          <span
            className="inline-block align-middle max-w-[150px] truncate text-xs text-amber-600 dark:text-amber-400"
            title={log.error_message}
          >
            {log.error_message}
          </span>
        )}
        <span className="text-xs text-secondary group-hover:text-brand-active transition-colors font-medium">
          {isZh ? '详情 →' : 'Detail →'}
        </span>
        {isAdmin && (
          <button
            type="button"
            onClick={handleDeleteClick}
            className={`p-1 text-secondary hover:text-rose-600 transition-colors rounded-md hover:bg-rose-500/10 inline-flex items-center align-middle cursor-pointer ${FOCUS_RING}`}
            title={isZh ? '删除此记录' : 'Delete log'}
            aria-label={isZh ? '删除此记录' : 'Delete log'}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </td>
    </tr>
  );
}
