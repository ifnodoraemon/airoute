import { AlertCircle, ArrowRight, Check, Copy, Sparkles } from 'lucide-react';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function rcaCardTone(type) {
  if (type === 'success') return 'bg-subtle/60 border-light text-primary';
  if (type === 'warning') return 'bg-amber-50/60 dark:bg-amber-950/20 border-amber-200/80 dark:border-amber-900/40 text-amber-900 dark:text-amber-200';
  return 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-200/80 dark:border-rose-900/40 text-rose-900 dark:text-rose-200';
}

function rcaBadgeTone(type) {
  if (type === 'success') return 'bg-surface border border-light text-secondary';
  if (type === 'warning') return 'bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300';
  return 'bg-rose-100 dark:bg-rose-900/60 text-rose-800 dark:text-rose-300';
}

function UpstreamErrorNotice({ errorMessage, rawErrorMessage, isClientClosed, onCopy, isZh }) {
  return (
    <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200/80 dark:border-rose-900/50 text-rose-800 dark:text-rose-300 text-xs">
      <div className="font-semibold mb-1 flex items-center justify-between gap-2">
        <span className="flex items-center space-x-1.5">
          <AlertCircle className="w-3.5 h-3.5" />
          <span>
            {isClientClosed
              ? (isZh ? '网关记录的断开原因（非上游回包）' : 'Gateway-recorded disconnect reason (not a raw upstream response)')
              : (isZh ? '上游异常原始回包' : 'Raw Upstream Error Message')}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onCopy(errorMessage)}
          className={`text-[11px] font-medium hover:underline flex items-center space-x-1 cursor-pointer rounded ${FOCUS_RING}`}
          title={isZh ? '复制完整错误文本' : 'Copy the full error text'}
        >
          <Copy className="w-3 h-3" />
          <span>{isZh ? '复制错误' : 'Copy error'}</span>
        </button>
      </div>
      <div className="font-mono mt-1 text-[11px] whitespace-pre-wrap break-all">{rawErrorMessage}</div>
    </div>
  );
}

function RcaHintCard({ rca, hasUpstreamDetail, isErrorLog, isClientClosed, errorMessage, model, onNavigate, onClose, isZh }) {
  return (
    <div className={`p-4 rounded-xl border text-xs ${rcaCardTone(rca.type)}`}>
      <div className="flex items-center justify-between mb-2 gap-2">
        <div className="flex items-center space-x-1.5 font-semibold">
          <Sparkles className="w-4 h-4 text-secondary shrink-0" />
          <span>{rca.title}</span>
        </div>
        <span className={`px-2 py-0.5 rounded-full text-[10px] font-medium shrink-0 ${rcaBadgeTone(rca.type)}`}>
          {rca.badge}
        </span>
      </div>
      <p className="leading-relaxed opacity-90">{rca.summary}</p>
      {hasUpstreamDetail && (
        <div className="mt-2.5 pt-2.5 border-t border-current/10">
          <span className="block text-xs font-semibold opacity-75 mb-1">
            {isClientClosed
              ? (isZh ? '网关侧记录（非上游回包）' : 'Gateway-side record (not an upstream response)')
              : (isZh ? '上游原始错误（权威依据）' : 'Upstream error (authoritative)')}
          </span>
          <code className="block font-mono text-[11px] break-all opacity-90">{errorMessage}</code>
        </div>
      )}
      {!hasUpstreamDetail && isErrorLog && (
        <p className="mt-2 text-xs opacity-75">
          {isClientClosed
            ? (isZh
              ? '说明：该状态码由网关在下游连接断开时生成，不是上游服务商返回的状态码，因此不作为上游故障的依据。'
              : 'Note: this status code is synthesized by the gateway on downstream disconnect; it is not an upstream provider status and is not evidence of an upstream failure.')
            : (isZh
              ? '本次请求未记录上游错误详情，以上仅为基于状态码的推测，不能作为根因结论。'
              : 'No upstream error detail was recorded for this request; the above is inferred from the status code only.')}
        </p>
      )}
      {rca.actionLabel && onNavigate && (
        <div className="mt-3 pt-2.5 border-t border-light/80 flex justify-end">
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigate(rca.actionTab, model);
            }}
            className="ui-btn ui-btn-primary ui-btn-sm"
          >
            <span>{rca.actionLabel}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

function RawLogJsonBlock({ log, copied, onCopyRaw, isZh }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-xs font-medium text-secondary">
          {isZh ? '原始日志 JSON' : 'Raw Log JSON'}
        </span>
        <button
          type="button"
          onClick={onCopyRaw}
          className={`text-xs text-brand-active hover:underline flex items-center space-x-1 font-medium cursor-pointer rounded ${FOCUS_RING}`}
        >
          {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制 JSON' : 'Copy JSON')}</span>
        </button>
      </div>
      <pre className="p-3.5 rounded-xl bg-code-bg text-code-text font-mono text-[11px] overflow-x-auto max-h-40 leading-normal border border-light">
        {JSON.stringify(log, null, 2)}
      </pre>
    </div>
  );
}

export default function LogDetailDiagnostics({
  log,
  errorMessage,
  hasUpstreamDetail,
  isErrorLog,
  isClientClosed,
  rca,
  copied,
  onCopy,
  onCopyRaw,
  onNavigate,
  onClose,
  isZh,
}) {
  return (
    <>
      {/* Error notice if failed */}
      {log.error_message && (
        <UpstreamErrorNotice
          errorMessage={errorMessage}
          rawErrorMessage={log.error_message}
          isClientClosed={isClientClosed}
          onCopy={onCopy}
          isZh={isZh}
        />
      )}

      {/* Heuristic remediation hint derived from status code; upstream error is authoritative */}
      {rca && (
        <RcaHintCard
          rca={rca}
          hasUpstreamDetail={hasUpstreamDetail}
          isErrorLog={isErrorLog}
          isClientClosed={isClientClosed}
          errorMessage={errorMessage}
          model={log.model}
          onNavigate={onNavigate}
          onClose={onClose}
          isZh={isZh}
        />
      )}

      {/* Raw JSON block */}
      <RawLogJsonBlock log={log} copied={copied} onCopyRaw={onCopyRaw} isZh={isZh} />
    </>
  );
}
