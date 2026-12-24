import { Activity, ArrowRight, Check, Clock, Play, Terminal } from 'lucide-react';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function tpsBadgeTone(tps) {
  const numeric = Number(tps);
  if (numeric >= 50) {
    return 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30';
  }
  if (numeric >= 15) {
    return 'bg-brand-selected text-brand-active border border-brand/25';
  }
  return 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30';
}

function WaterfallMetricsGrid({ log, channelChain, finalChannel, changedChannel, isZh }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      <div className="p-3.5 rounded-xl bg-subtle/60 border border-light">
        <span className="ui-meta block font-medium">{isZh ? '请求模型' : 'Model'}</span>
        <span className="text-xs font-mono font-semibold text-primary truncate block mt-1">
          {log.model || '-'}
        </span>
      </div>
      <div className="p-3.5 rounded-xl bg-subtle/60 border border-light">
        <span className="ui-meta block font-medium">{isZh ? '最终渠道' : 'Final channel'}</span>
        <span className="text-xs font-medium font-mono text-primary block mt-1">
          {finalChannel || (isZh ? '未调用上游' : 'No upstream called')}
        </span>
        {channelChain.length > 1 && (
          <details className="mt-2 text-xs">
            <summary className="text-brand-active cursor-pointer">
              {isZh
                ? (changedChannel ? '路由轨迹 · 跨渠道切换' : '路由轨迹 · 同渠道重试')
                : (changedChannel ? 'Route path · channel failover' : 'Route path · same-channel retry')}
            </summary>
            <span
              className="flex flex-wrap items-center gap-1 mt-1 font-mono text-[11px] text-primary"
              title={isZh ? '按实际尝试顺序排列，重复名称表示重试' : 'Actual attempt order; repeated names indicate retries'}
            >
              {channelChain.map((name, index) => (
                <span key={`${name}-${index}`} className="inline-flex items-center gap-1">
                  {index > 0 && <ArrowRight className="w-3 h-3 text-secondary" />}
                  <span className="px-1.5 py-0.5 rounded-md bg-surface border border-light">
                    {name}
                  </span>
                </span>
              ))}
            </span>
          </details>
        )}
      </div>
      <div className="p-3.5 rounded-xl bg-subtle/60 border border-light">
        <span className="ui-meta block font-medium">{isZh ? '首字延迟 (TTFT)' : 'TTFT Latency'}</span>
        <span className="text-xs font-mono tabular-nums font-semibold text-amber-600 dark:text-amber-400 block mt-1">
          {log.ttft_ms ? `${log.ttft_ms} ms` : '-'}
        </span>
      </div>
      <div className="p-3.5 rounded-xl bg-subtle/60 border border-light">
        <span className="ui-meta block font-medium">{isZh ? '总执行耗时' : 'Total Duration'}</span>
        <span className="text-xs font-mono tabular-nums font-semibold text-primary block mt-1">
          {log.duration_ms} ms
        </span>
      </div>
    </div>
  );
}

function WaterfallDiagnosticsBar({ log, copiedCurl, onCopyCurl, onNavigate, onFilterBySession, onClose, isZh }) {
  return (
    <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-subtle border border-light">
      <span className="text-[11px] font-semibold text-secondary px-1">
        {isZh ? '快捷排障:' : 'Diagnostics:'}
      </span>
      <button
        type="button"
        onClick={onCopyCurl}
        className={`px-2.5 py-1 rounded-lg bg-surface hover:bg-subtle text-primary text-xs font-medium border border-light transition flex items-center space-x-1.5 shadow-2xs cursor-pointer ${FOCUS_RING}`}
        title={isZh ? '复制聊天接口示例，请填写有效密钥；不包含原始请求内容' : 'Copy a chat API example; replace YOUR_API_KEY. Original request body is not included.'}
      >
        {copiedCurl ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Terminal className="w-3.5 h-3.5 text-brand-active" />}
        <span>{copiedCurl ? (isZh ? '已复制 cURL 指令' : 'cURL Copied') : (isZh ? '复制聊天 cURL 示例' : 'Copy chat example')}</span>
      </button>

      {onNavigate && (
        <button
          type="button"
          onClick={() => {
            onClose();
            onNavigate('playground', log.model);
          }}
          className={`px-2.5 py-1 rounded-lg bg-surface hover:bg-subtle text-primary text-xs font-medium border border-light transition flex items-center space-x-1.5 shadow-2xs cursor-pointer ${FOCUS_RING}`}
          title={isZh ? '在 Playground 演练测试此模型' : 'Test this model in Playground'}
        >
          <Play className="w-3.5 h-3.5 text-emerald-500" />
          <span>{isZh ? 'Playground 演练' : 'Open Playground'}</span>
        </button>
      )}

      {log.trace_id && onFilterBySession && (
        <button
          type="button"
          onClick={() => {
            onFilterBySession(log.trace_id, 'trace_id');
            onClose();
          }}
          className={`px-2.5 py-1 rounded-lg bg-surface hover:bg-subtle text-primary text-xs font-medium border border-light transition flex items-center space-x-1.5 shadow-2xs cursor-pointer ${FOCUS_RING}`}
          title={isZh ? '在调用日志中锁定该 Trace ID' : 'Filter by this Trace ID'}
        >
          <Activity className="w-3.5 h-3.5 text-amber-500" />
          <span>{isZh ? '追踪全链路' : 'Trace Flow'}</span>
        </button>
      )}
    </div>
  );
}

function WaterfallLatencyCard({ waterfall, isZh }) {
  return (
    <div className="p-3.5 rounded-xl border border-light bg-subtle/50 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span className="font-semibold text-primary flex items-center space-x-1.5">
          <Clock className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '时延瀑布与解码速率' : 'Latency Waterfall & TPS'}</span>
        </span>
        {waterfall.tps && (
          <span className={`px-2 py-0.5 rounded-full text-[11px] font-mono tabular-nums font-semibold ${tpsBadgeTone(waterfall.tps)}`}>
            {waterfall.tps} tok/s {isZh ? '解码速率' : 'TPS'}
          </span>
        )}
      </div>

      <div className="w-full h-2.5 rounded-full bg-subtle border border-light/60 overflow-hidden flex">
        {waterfall.ttftPct > 0 && (
          <div
            style={{ width: `${waterfall.ttftPct}%` }}
            className="h-full bg-amber-500 transition-all duration-300"
            title={`TTFT: ${waterfall.ttft}ms (${waterfall.ttftPct}%)`}
          />
        )}
        {waterfall.genPct > 0 && (
          <div
            style={{ width: `${waterfall.genPct}%` }}
            className="h-full bg-brand transition-all duration-300"
            title={`Generation: ${waterfall.gen}ms (${waterfall.genPct}%)`}
          />
        )}
      </div>

      <div className="flex items-center justify-between text-[11px] text-secondary font-mono tabular-nums">
        <div className="flex items-center space-x-3 font-sans">
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-xs bg-amber-500" />
            <span>{isZh ? '首字延迟(TTFT): ' : 'TTFT: '}</span>
            <strong className="text-primary font-mono tabular-nums">{waterfall.ttft}ms</strong>
            <span className="font-mono tabular-nums">({waterfall.ttftPct}%)</span>
          </span>
          <span className="flex items-center space-x-1">
            <span className="w-2 h-2 rounded-xs bg-brand" />
            <span>{isZh ? '流式解码: ' : 'Generation: '}</span>
            <strong className="text-primary font-mono tabular-nums">{waterfall.gen}ms</strong>
            <span className="font-mono tabular-nums">({waterfall.genPct}%)</span>
          </span>
        </div>
        <span>{waterfall.dur}ms</span>
      </div>
    </div>
  );
}

export default function LogDetailWaterfall({
  log,
  channelChain,
  finalChannel,
  changedChannel,
  waterfall,
  copiedCurl,
  onCopyCurl,
  onNavigate,
  onFilterBySession,
  onClose,
  isZh,
}) {
  return (
    <>
      {/* Top key metric cards */}
      <WaterfallMetricsGrid
        log={log}
        channelChain={channelChain}
        finalChannel={finalChannel}
        changedChannel={changedChannel}
        isZh={isZh}
      />

      {/* Quick troubleshooting actions toolbar */}
      <WaterfallDiagnosticsBar
        log={log}
        copiedCurl={copiedCurl}
        onCopyCurl={onCopyCurl}
        onNavigate={onNavigate}
        onFilterBySession={onFilterBySession}
        onClose={onClose}
        isZh={isZh}
      />

      {/* Latency waterfall & TPS breakdown */}
      {waterfall && waterfall.dur > 0 && (
        <WaterfallLatencyCard waterfall={waterfall} isZh={isZh} />
      )}
    </>
  );
}
