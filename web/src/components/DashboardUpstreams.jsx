import { Activity, RefreshCw, Plus, Play } from 'lucide-react';

function UpstreamHeader({ batchTesting, channelsCount, handleBatchTest, isZh, setCurrentTab }) {
  return (
    <div className="p-5 pb-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
      <div>
        <h3 className="font-semibold text-sm text-primary">
          {isZh ? '上游渠道健康度' : 'Upstream Provider Health'}
        </h3>
        <p className="ui-meta mt-0.5">{isZh ? '通道探测与熔断状态' : 'Probe latency and breaker state'}</p>
      </div>
      <div className="flex items-center gap-2">
        <button onClick={handleBatchTest} disabled={batchTesting || channelsCount === 0} className="ui-btn-secondary ui-btn-sm">
          <Activity className={`w-3.5 h-3.5 text-secondary ${batchTesting ? 'animate-spin' : ''}`} />
          <span>{batchTesting ? (isZh ? '体检中...' : 'Probing...') : (isZh ? '全渠道体检' : 'Probe All')}</span>
        </button>
        <button onClick={() => setCurrentTab('channels')} className="ui-btn-secondary ui-btn-sm">
          {isZh ? `渠道管理 (${channelsCount}) →` : `Manage Channels (${channelsCount}) →`}
        </button>
      </div>
    </div>
  );
}

function UpstreamRow({ ch, handleTestChannel, isZh, latInfo, testingId }) {
  const breaker = ch.breaker_status || 'CLOSED';
  const dotCls = breaker === 'CLOSED' ? 'bg-emerald-500' : breaker === 'HALF-OPEN' ? 'bg-amber-500 animate-pulse' : 'bg-rose-500';
  const breakerLabel = breaker === 'CLOSED' ? (isZh ? '正常' : 'Healthy') : breaker === 'HALF-OPEN' ? (isZh ? '探测中' : 'Probing') : (isZh ? '已熔断' : 'Tripped');
  return (
    <tr className="ui-tr-hover">
      <td className="ui-td font-medium text-primary">
        <div className="min-w-0">
          <div className="truncate">{ch.name}</div>
          <div className="ui-meta font-mono truncate max-w-[220px]">{ch.base_url}</div>
        </div>
      </td>
      <td className="ui-td font-mono text-xs text-secondary">{ch.type}</td>
      <td className="ui-td font-mono tabular-nums text-right text-secondary">{ch.models?.length || 0}</td>
      <td className="ui-td">
        <span className="inline-flex items-center space-x-1.5 text-xs text-primary whitespace-nowrap">
          <span className={`w-1.5 h-1.5 rounded-full ${dotCls}`} />
          <span>{breakerLabel}</span>
        </span>
      </td>
      <td className="ui-td font-mono tabular-nums text-right whitespace-nowrap">
        {latInfo ? (
          latInfo.success ? (
            <span className="text-emerald-600 dark:text-emerald-400 font-medium">{latInfo.latency_ms} ms</span>
          ) : (
            <span className="text-rose-500">{isZh ? '异常' : 'Error'}</span>
          )
        ) : (
          <span className="text-secondary">—</span>
        )}
      </td>
      <td className="ui-td text-right">
        <button onClick={() => handleTestChannel && handleTestChannel(ch)} disabled={testingId === ch.id} className="ui-btn-secondary ui-btn-sm" title={isZh ? '连通性测试' : 'Ping test'}>
          {testingId === ch.id ? <RefreshCw className="w-3 h-3 animate-spin text-secondary" /> : <Play className="w-3 h-3 text-secondary" />}
          <span className="hidden sm:inline">Ping</span>
        </button>
      </td>
    </tr>
  );
}

function UpstreamTable({ channelLatencies, channels, handleTestChannel, isZh, testingId }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse min-w-[560px]">
        <thead>
          <tr className="border-t border-light bg-subtle/40">
            <th className="ui-th">{isZh ? '服务商' : 'Provider'}</th>
            <th className="ui-th">{isZh ? '引擎' : 'Engine'}</th>
            <th className="ui-th text-right">{isZh ? '模型' : 'Models'}</th>
            <th className="ui-th">{isZh ? '熔断状态' : 'Breaker'}</th>
            <th className="ui-th text-right">{isZh ? '最近延迟' : 'Latency'}</th>
            <th className="ui-th text-right">{isZh ? '操作' : 'Action'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light/60">
          {channels.map((ch) => (
            <UpstreamRow
              key={ch.id}
              ch={ch}
              handleTestChannel={handleTestChannel}
              isZh={isZh}
              latInfo={channelLatencies[ch.id]}
              testingId={testingId}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function DashboardUpstreams({
  adminUser, batchTesting, channelLatencies, channels, handleBatchTest, handleTestChannel, isZh,
  setCurrentTab, setShowChannelModal, testingId,
}) {
  return (
    <div className="ui-card overflow-hidden">
      <UpstreamHeader {...{ batchTesting, channelsCount: channels.length, handleBatchTest, isZh, setCurrentTab }} />
      {channels.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center justify-center space-y-3 border-t border-light">
          <h4 className="font-medium text-sm text-primary">{isZh ? '暂无服务商' : 'No Providers Connected'}</h4>
          {adminUser?.role === 'admin' && setShowChannelModal && (
            <button onClick={() => setShowChannelModal(true)} className="ui-btn-primary">
              <Plus className="w-3.5 h-3.5" />
              <span>{isZh ? '接入服务商' : 'Add Channel'}</span>
            </button>
          )}
        </div>
      ) : (
        <UpstreamTable {...{ channelLatencies, channels, handleTestChannel, isZh, testingId }} />
      )}
    </div>
  );
}
