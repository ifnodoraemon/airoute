import { Check, Copy, Search, Trash2 } from 'lucide-react';
import {
  formatDuration,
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

function TraceIdLine({ traceId, copiedId, isZh, onCopy, onFilterTrace }) {
  return (
    <div className="flex items-center space-x-1.5">
      <span className="text-primary truncate max-w-[120px] font-medium" title={traceId}>
        {traceId ? traceId : <span className="text-secondary font-sans">-</span>}
      </span>
      {traceId && (
        <>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onCopy(traceId, 'Trace ID'); }}
            className={`p-1 hover:bg-subtle rounded-md text-secondary hover:text-primary transition-colors cursor-pointer ${FOCUS_RING}`}
            title={isZh ? '复制 Trace ID' : 'Copy Trace ID'}
            aria-label={isZh ? '复制 Trace ID' : 'Copy Trace ID'}
          >
            {copiedId === traceId ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onFilterTrace(traceId); }}
            className={`p-1 hover:bg-subtle rounded-md text-secondary hover:text-brand-active transition-colors cursor-pointer ${FOCUS_RING}`}
            title={isZh ? '按 Trace ID 快速过滤' : 'Quick filter by Trace ID'}
            aria-label={isZh ? '按 Trace ID 快速过滤' : 'Quick filter by Trace ID'}
          >
            <Search className="w-3 h-3" />
          </button>
        </>
      )}
    </div>
  );
}

function SessionIdLine({ sessionId, isZh, onCopy }) {
  return (
    <div className="flex items-center space-x-1 mt-0.5">
      <span
        className="text-xs text-secondary truncate max-w-[110px]"
        title={isZh ? `会话: ${sessionId}` : `Session: ${sessionId}`}
      >
        {isZh ? '会话:' : 'Session:'} {sessionId}
      </span>
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); onCopy(sessionId, isZh ? '会话 ID' : 'Session ID'); }}
        className={`text-secondary hover:text-primary cursor-pointer rounded ${FOCUS_RING}`}
        title={isZh ? '复制会话 ID' : 'Copy Session ID'}
        aria-label={isZh ? '复制会话 ID' : 'Copy Session ID'}
      >
        <Copy className="w-2.5 h-2.5" />
      </button>
    </div>
  );
}

export function TraceSessionCell({ log, copiedId, isZh, onCopy, onFilterTrace }) {
  return (
    <td className="py-3 px-3.5 font-mono tabular-nums text-xs border-b border-light/60">
      <TraceIdLine
        traceId={log.trace_id}
        copiedId={copiedId}
        isZh={isZh}
        onCopy={onCopy}
        onFilterTrace={onFilterTrace}
      />
      {log.session_id && (
        <SessionIdLine sessionId={log.session_id} isZh={isZh} onCopy={onCopy} />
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
  );
}

export function ModelProviderCell({ log, isZh }) {
  return (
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
  );
}

export function TokenMetricCells({ log }) {
  const uncachedPrompt = getUncachedPrompt(log);
  const tps = getLogTPS(log);

  return (
    <>
      <td className="py-3 px-2 text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap border-b border-light/60">
        {uncachedPrompt.toLocaleString()}
      </td>
      <td className="py-3 px-2 text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap border-b border-light/60">
        {(log.completion_tokens || 0).toLocaleString()}
      </td>
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        {(log.cached_tokens || 0) > 0 ? (
          <span className="text-amber-600 dark:text-amber-400 font-medium">
            {(log.cached_tokens || 0).toLocaleString()}
          </span>
        ) : (
          <span className="text-secondary">-</span>
        )}
      </td>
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
    </>
  );
}

export function CostDurationCells({ log, isZh }) {
  return (
    <>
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
      <td className="py-3 px-2 text-right font-mono tabular-nums whitespace-nowrap border-b border-light/60">
        <div className={`font-semibold ${durationTone(log.duration_ms || 0)}`}>
          {formatDuration(log.duration_ms ?? 0)}
        </div>
        <div className="text-xs font-mono text-secondary">
          TTFT: {(log.ttft_ms || 0) > 0 ? formatDuration(log.ttft_ms) : '-'}
        </div>
      </td>
    </>
  );
}

export function StatusActionsCell({ log, isAdmin, isZh, onDeleteClick }) {
  const isError = (log.status_code && log.status_code >= 400) || !!log.error_message;

  return (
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
          onClick={onDeleteClick}
          className={`p-1 text-secondary hover:text-rose-600 transition-colors rounded-md hover:bg-rose-500/10 inline-flex items-center align-middle cursor-pointer ${FOCUS_RING}`}
          title={isZh ? '删除此记录' : 'Delete log'}
          aria-label={isZh ? '删除此记录' : 'Delete log'}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </td>
  );
}
