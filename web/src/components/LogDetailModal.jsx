import { SupportForm } from './SupportTickets';
import { useMemo, useState } from 'react';
import { Activity, Trash2, X } from 'lucide-react';
import { requestConfirm } from '../lib/confirmBus';
import {
  buildCurlExample, computeLogWaterfall, deriveChannelRoute, deriveLogRca,
} from '../lib/logDetailMetrics';
import useModalA11y from '../hooks/useModalA11y';
import LogDetailWaterfall from './logs/LogDetailWaterfall';
import LogDetailMetadata from './logs/LogDetailMetadata';
import LogDetailDiagnostics from './logs/LogDetailDiagnostics';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function LogDetailHeader({ log, isSuccess, isZh, onClose }) {
  return (
    <div className="p-6 border-b border-light flex items-center justify-between">
      <div className="flex items-center space-x-3">
        <div className={`w-9 h-9 rounded-lg flex items-center justify-center border ${
          isSuccess
            ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
            : 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
        }`}>
          <Activity className="w-4 h-4" />
        </div>
        <div>
          <h3 id="log-detail-modal-title-1" className="font-semibold text-base text-primary tracking-tight flex items-center space-x-2">
            <span>{isZh ? '请求审计详情' : 'Audit Log Inspector'}</span>
            <span className={`text-xs px-2 py-0.5 rounded-full font-mono tabular-nums font-medium ${
              isSuccess
                ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                : 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30'
            }`}>
              HTTP {log.status_code || 200}
            </span>
          </h3>
          <p className="text-xs text-secondary mt-0.5 font-mono tabular-nums">
            {isZh ? '记录 #' : 'Log #'}{log.id} · {log.created_at ? new Date(log.created_at).toLocaleString() : (isZh ? '刚刚' : 'Just now')}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label={isZh ? '关闭详情弹窗' : 'Close inspector'}
        className={`p-1.5 hover:bg-subtle rounded-lg text-secondary hover:text-primary transition cursor-pointer ${FOCUS_RING}`}
      >
        <X className="w-5 h-5" />
      </button>
    </div>
  );
}

function LogDetailBody({ log, route, waterfall, rca, copied, copiedCurl, actions, isZh }) {
  const errorMessage = (log.error_message ? String(log.error_message) : '').trim();
  const hasUpstreamDetail = errorMessage.length > 0;
  const isErrorLog = (log.status_code || 200) >= 400 || hasUpstreamDetail;
  const isClientClosed = log.status_code === 499;

  return (
    <div className="p-6 space-y-5 overflow-y-auto flex-1 text-sm">
      {log.trace_id && <SupportForm key={log.trace_id} traceId={log.trace_id} isZh={isZh} />}
      <LogDetailWaterfall
        log={log} channelChain={route.channelChain} finalChannel={route.finalChannel}
        changedChannel={route.changedChannel} waterfall={waterfall} copiedCurl={copiedCurl}
        onCopyCurl={actions.handleCopyCurl} onNavigate={actions.onNavigate}
        onFilterBySession={actions.onFilterBySession} onClose={actions.onClose} isZh={isZh}
      />
      <LogDetailMetadata
        log={log} isZh={isZh} onCopyValue={actions.handleCopyValue}
        onFilterBySession={actions.onFilterBySession} onOpenTrace={actions.onOpenTrace} onClose={actions.onClose}
      />
      <LogDetailDiagnostics
        log={log} errorMessage={errorMessage} hasUpstreamDetail={hasUpstreamDetail}
        isErrorLog={isErrorLog} isClientClosed={isClientClosed} rca={rca} copied={copied}
        onCopy={actions.onCopy} onCopyRaw={actions.handleCopyRaw} onNavigate={actions.onNavigate}
        onClose={actions.onClose} isZh={isZh}
      />
    </div>
  );
}

function LogDetailFooter({ onDeleteLog, handleDelete, onClose, isZh }) {
  return (
    <div className="p-4 bg-subtle/60 border-t border-light flex items-center justify-between mt-auto">
      <div>
        {onDeleteLog && (
          <button
            type="button"
            onClick={handleDelete}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition flex items-center space-x-1.5 cursor-pointer border border-rose-500/30 shadow-2xs ${FOCUS_RING}`}
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{isZh ? '删除此日志' : 'Delete Log'}</span>
          </button>
        )}
      </div>
      <button
        type="button"
        onClick={onClose}
        className={`px-4 py-2 bg-surface hover:bg-subtle text-primary border border-light rounded-lg text-xs font-medium transition cursor-pointer ${FOCUS_RING}`}
      >
        {isZh ? '关闭' : 'Close'}
      </button>
    </div>
  );
}

function useLogDetailActions({ log, onClose, onCopy, onDeleteLog, isZh }) {
  const [copied, setCopied] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);
  const handleCopyValue = (value) => {
    onCopy(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  const handleCopyRaw = () => {
    if (log) handleCopyValue(JSON.stringify(log, null, 2));
  };
  const handleCopyCurl = () => {
    if (!log) return;
    onCopy(buildCurlExample(log, window.location.origin));
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 2000);
  };
  const handleDelete = async () => {
    const ok = await requestConfirm({
      title: isZh ? '删除审计日志' : 'Delete audit log',
      description: isZh ? '确认删除该条审计调用日志？' : 'Are you sure you want to delete this audit log?',
    });
    if (ok) {
      onDeleteLog(log.id);
      onClose();
    }
  };
  return { copied, copiedCurl, handleCopyValue, handleCopyRaw, handleCopyCurl, handleDelete };
}

export default function LogDetailModal({
  log, onClose, onCopy, onFilterBySession, onDeleteLog, onNavigate, onOpenTrace, lang = 'zh',
}) {
  useModalA11y(!!log, onClose);
  const isZh = lang === 'zh';
  const waterfall = useMemo(() => computeLogWaterfall(log), [log]);
  const route = useMemo(() => deriveChannelRoute(log), [log]);
  const rca = useMemo(() => deriveLogRca(log, isZh), [log, isZh]);
  const state = useLogDetailActions({ log, onClose, onCopy, onDeleteLog, isZh });

  if (!log) return null;
  const isSuccess = log.status_code >= 200 && log.status_code < 300;
  const actions = { ...state, onCopy, onFilterBySession, onNavigate, onOpenTrace, onClose };

  return (
    <div
      className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="log-detail-modal-title-1"
        className="fixed inset-y-0 right-0 w-full max-w-xl bg-surface border-l border-light shadow-2xl flex flex-col h-full animate-in slide-in-from-right duration-200"
      >
        <LogDetailHeader log={log} isSuccess={isSuccess} isZh={isZh} onClose={onClose} />
        <LogDetailBody
          log={log} route={route} waterfall={waterfall} rca={rca}
          copied={state.copied} copiedCurl={state.copiedCurl} actions={actions} isZh={isZh}
        />
        <LogDetailFooter onDeleteLog={onDeleteLog} handleDelete={state.handleDelete} onClose={onClose} isZh={isZh} />
      </div>
    </div>
  );
}
