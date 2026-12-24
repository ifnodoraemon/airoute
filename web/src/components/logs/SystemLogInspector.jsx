import { Info, Flame, AlertTriangle, X } from 'lucide-react';
import { getLevelStyle } from './SystemLogStyles';

function DiagnosticTip({ category, isZh }) {
  if (category === 'breaker') {
    return (
      <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-rose-300 text-[11px] space-y-1">
        <div className="font-semibold flex items-center gap-1">
          <Flame className="w-3.5 h-3.5 text-rose-400" />
          <span>{isZh ? '熔断故障排查建议' : 'Breaker Troubleshooting'}</span>
        </div>
        <p className="text-rose-400/90 leading-normal font-sans">
          {isZh
            ? '该渠道因连续多次请求超时或 5xx 错误已被断路器熔断隔离。流量正在转移至备用渠道。建议检查该上游提供商状态或临时切换备用权重。'
            : 'Channel tripped due to upstream consecutive errors or timeouts. Traffic is failing over to healthy providers.'}
        </p>
      </div>
    );
  }

  if (category === 'prober') {
    return (
      <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-800/60 text-amber-300 text-[11px] space-y-1">
        <div className="font-semibold flex items-center gap-1">
          <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
          <span>{isZh ? '渠道探活告警建议' : 'Prober Diagnostic'}</span>
        </div>
        <p className="text-amber-400/90 leading-normal font-sans">
          {isZh
            ? '网关探活程序检测到上游提供商响应异常或延迟超过阈值，请检查上游 Base URL 网络连通性。'
            : 'Upstream probe detected connectivity failures or latency spikes. Verify provider base URL.'}
        </p>
      </div>
    );
  }

  return null;
}

function InspectorMetadata({ log, isZh }) {
  return (
    <div className="space-y-2 text-xs">
      <div className="flex items-center justify-between py-1 border-b border-slate-800/60">
        <span className="text-slate-400">{isZh ? '级别' : 'Level'}:</span>
        <span className={`px-2 py-0.5 rounded font-bold border text-[11px] ${getLevelStyle(log.level)}`}>
          {log.level}
        </span>
      </div>
      <div className="flex items-center justify-between py-1 border-b border-slate-800/60">
        <span className="text-slate-400">{isZh ? '时间戳' : 'Time'}:</span>
        <span className="text-slate-200 font-mono tabular-nums text-[11px]">
          {new Date(log.timestamp).toLocaleString()}
        </span>
      </div>
      <div className="flex items-center justify-between py-1 border-b border-slate-800/60">
        <span className="text-slate-400">{isZh ? '节点' : 'Node'}:</span>
        <span className="text-blue-300 font-mono text-[11px]">{log.node_id || 'airoute-gateway'}</span>
      </div>
      {log.trace_id && (
        <div className="flex items-center justify-between py-1 border-b border-slate-800/60">
          <span className="text-slate-400">Trace ID:</span>
          <span className="text-sky-300 font-mono text-[11px] select-all">{log.trace_id}</span>
        </div>
      )}
    </div>
  );
}

export default function SystemLogInspector({ log, onClose, isZh }) {
  const hasAttrs = log.attrs && Object.keys(log.attrs).length > 0;

  return (
    <div className="w-80 md:w-96 border-l border-slate-800 bg-white/[0.03] p-4 overflow-y-auto space-y-4 shrink-0 animate-in slide-in-from-right duration-150">
      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
        <span className="font-semibold text-code-text font-sans text-xs flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-blue-400" />
          <span>{isZh ? '排障日志详情分析' : 'Troubleshooting Log Detail'}</span>
        </span>
        <button
          type="button"
          onClick={onClose}
          aria-label={isZh ? '关闭日志详情' : 'Close log details'}
          className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/50"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <InspectorMetadata log={log} isZh={isZh} />

      <div className="space-y-1">
        <span className="text-[11px] text-slate-400 font-semibold">{isZh ? '日志消息' : 'Message'}:</span>
        <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-code-text break-all select-all">
          {log.message}
        </div>
      </div>

      {hasAttrs && (
        <div className="space-y-1">
          <span className="text-[11px] text-slate-400 font-semibold">
            {isZh ? '结构化元数据' : 'Structured Attributes'}:
          </span>
          <pre className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 text-emerald-400 text-[10px] overflow-x-auto select-all leading-relaxed">
            {JSON.stringify(log.attrs, null, 2)}
          </pre>
        </div>
      )}

      <DiagnosticTip category={log.category} isZh={isZh} />
    </div>
  );
}
