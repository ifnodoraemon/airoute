import { Clock } from 'lucide-react';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

export default function LogsFilterPanel({
  isZh,
  timeRange,
  setTimeRange,
  customStartTime,
  setCustomStartTime,
  customEndTime,
  setCustomEndTime,
  fetchLogs,
  displayedCount,
  logTotal,
  modelFilter,
  setModelFilter,
  availableModels,
  channelFilter,
  setChannelFilter,
  availableChannels,
  statusFilter,
  setStatusFilter,
  cacheFilter,
  setCacheFilter,
  latencyFilter,
  setLatencyFilter,
}) {
  const ranges = [
    { id: 'all', label: isZh ? '全部' : 'All' },
    { id: '1h', label: isZh ? '近 1 小时' : '1h' },
    { id: 'today', label: isZh ? '今天' : 'Today' },
    { id: '7d', label: isZh ? '近 7 天' : '7d' },
    { id: 'custom', label: isZh ? '自定义' : 'Custom' },
  ];

  return (
    <div className="p-4 bg-surface border border-light rounded-xl shadow-2xs space-y-3 animate-in fade-in">
      {/* Row 1: Time range and matching count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="ui-meta font-medium flex items-center space-x-1">
            <Clock className="w-3.5 h-3.5 text-secondary" />
            <span>{isZh ? '时间跨度:' : 'Time Range:'}</span>
          </span>
          <div className="inline-flex bg-subtle p-0.5 rounded-lg border border-light">
            {ranges.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setTimeRange(item.id)}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${FOCUS_RING} ${
                  timeRange === item.id
                    ? 'bg-surface text-brand-active shadow-2xs font-semibold'
                    : 'text-secondary hover:text-primary'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          {timeRange === 'custom' && (
            <div className="flex items-center space-x-1.5 animate-in fade-in">
              <input
                type="datetime-local"
                value={customStartTime}
                onChange={(e) => setCustomStartTime(e.target.value)}
                className="bg-surface border border-light rounded-lg px-2 py-1 text-xs text-primary shadow-2xs"
                title={isZh ? '开始时间' : 'Start time'}
              />
              <span className="ui-meta">{isZh ? '至' : 'to'}</span>
              <input
                type="datetime-local"
                value={customEndTime}
                onChange={(e) => setCustomEndTime(e.target.value)}
                className="bg-surface border border-light rounded-lg px-2 py-1 text-xs text-primary shadow-2xs"
                title={isZh ? '结束时间' : 'End time'}
              />
              <button
                type="button"
                onClick={() => fetchLogs({ timeRange: 'custom' })}
                className="ui-btn ui-btn-primary ui-btn-sm"
              >
                {isZh ? '查询' : 'Query'}
              </button>
            </div>
          )}
        </div>

        <div className="ui-meta font-mono tabular-nums">
          {isZh
            ? `本页 ${displayedCount} 条${logTotal > 0 ? ` · 全库匹配 ${logTotal} 条` : ''}（搜索与筛选作用于全部记录）`
            : `${displayedCount} on this page${logTotal > 0 ? ` · ${logTotal} matching in total` : ''} (search/filter cover all records)`}
        </div>
      </div>

      {/* Row 2: Multi-condition facet selectors */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 pt-3 border-t border-light">
        <div>
          <label className="block mb-1 text-xs font-medium text-secondary">
            {isZh ? '请求模型' : 'Model'}
          </label>
          <select
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            className="ui-field ui-field-sm cursor-pointer font-mono"
          >
            <option value="all">{isZh ? '全部模型' : 'All Models'}</option>
            {availableModels.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block mb-1 text-xs font-medium text-secondary">
            {isZh ? '命中渠道' : 'Channel'}
          </label>
          <select
            value={channelFilter}
            onChange={(e) => setChannelFilter(e.target.value)}
            className="ui-field ui-field-sm cursor-pointer font-mono"
          >
            <option value="all">{isZh ? '全部服务商渠道' : 'All Channels'}</option>
            {availableChannels.map((ch) => (
              <option key={ch} value={ch}>{ch}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block mb-1 text-xs font-medium text-secondary">
            {isZh ? '响应状态' : 'HTTP Status'}
          </label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="ui-field ui-field-sm cursor-pointer"
          >
            <option value="all">{isZh ? '全部状态 (2xx/4xx/5xx)' : 'All Statuses'}</option>
            <option value="success">{isZh ? '● 仅成功 (2xx)' : 'Success Only'}</option>
            <option value="error">{isZh ? '▲ 仅异常（含流中断）' : 'Errors (including stream failures)'}</option>
          </select>
        </div>

        <div>
          <label className="block mb-1 text-xs font-medium text-secondary">
            {isZh ? '前缀缓存' : 'Prompt Cache'}
          </label>
          <select
            value={cacheFilter}
            onChange={(e) => setCacheFilter(e.target.value)}
            className="ui-field ui-field-sm cursor-pointer"
          >
            <option value="all">{isZh ? '全部缓存状态' : 'All Cache'}</option>
            <option value="cached">{isZh ? '命中前缀缓存 (>0)' : 'Cache Hit'}</option>
            <option value="uncached">{isZh ? '未命中缓存 (=0)' : 'Cache Miss'}</option>
          </select>
        </div>

        <div>
          <label className="block mb-1 text-xs font-medium text-secondary">
            {isZh ? '耗时区间' : 'Latency Range'}
          </label>
          <select
            value={latencyFilter}
            onChange={(e) => setLatencyFilter(e.target.value)}
            className="ui-field ui-field-sm cursor-pointer"
          >
            <option value="all">{isZh ? '全部耗时区间' : 'All Latencies'}</option>
            <option value="fast">{isZh ? '快速请求 (≤1s)' : 'Fast (≤1s)'}</option>
            <option value="slow">{isZh ? '慢请求 (>1s)' : 'Slow (>1s)'}</option>
          </select>
        </div>
      </div>
    </div>
  );
}
