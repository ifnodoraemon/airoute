import { Clock } from 'lucide-react';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

function CustomTimeRangeInputs({ customStartTime, setCustomStartTime, customEndTime, setCustomEndTime, fetchLogs, isZh }) {
  return (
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
  );
}

function TimeRangeRow({
  isZh, timeRange, setTimeRange, customStartTime, setCustomStartTime,
  customEndTime, setCustomEndTime, fetchLogs, displayedCount, logTotal,
}) {
  const ranges = [
    { id: 'all', label: isZh ? '全部' : 'All' },
    { id: '1h', label: isZh ? '近 1 小时' : '1h' },
    { id: 'today', label: isZh ? '今天' : 'Today' },
    { id: '7d', label: isZh ? '近 7 天' : '7d' },
    { id: 'custom', label: isZh ? '自定义' : 'Custom' },
  ];

  return (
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
          <CustomTimeRangeInputs
            customStartTime={customStartTime}
            setCustomStartTime={setCustomStartTime}
            customEndTime={customEndTime}
            setCustomEndTime={setCustomEndTime}
            fetchLogs={fetchLogs}
            isZh={isZh}
          />
        )}
      </div>

      <div className="ui-meta font-mono tabular-nums">
        {isZh
          ? `本页 ${displayedCount} 条${logTotal > 0 ? ` · 全库匹配 ${logTotal} 条` : ''}（搜索与筛选作用于全部记录）`
          : `${displayedCount} on this page${logTotal > 0 ? ` · ${logTotal} matching in total` : ''} (search/filter cover all records)`}
      </div>
    </div>
  );
}

function FacetSelect({ label, value, onChange, mono = false, options }) {
  return (
    <div>
      <label className="block mb-1 text-xs font-medium text-secondary">
        {label}
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`ui-field ui-field-sm cursor-pointer${mono ? ' font-mono' : ''}`}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}

function buildEntityFacets({
  isZh, modelFilter, setModelFilter, availableModels,
  channelFilter, setChannelFilter, availableChannels,
}) {
  return [
    {
      key: 'model',
      label: isZh ? '请求模型' : 'Model',
      value: modelFilter,
      onChange: setModelFilter,
      mono: true,
      options: [
        { value: 'all', label: isZh ? '全部模型' : 'All Models' },
        ...availableModels.map((m) => ({ value: m, label: m })),
      ],
    },
    {
      key: 'channel',
      label: isZh ? '命中渠道' : 'Channel',
      value: channelFilter,
      onChange: setChannelFilter,
      mono: true,
      options: [
        { value: 'all', label: isZh ? '全部服务商渠道' : 'All Channels' },
        ...availableChannels.map((ch) => ({ value: ch, label: ch })),
      ],
    },
  ];
}

function buildMetricFacets({
  isZh, statusFilter, setStatusFilter, cacheFilter, setCacheFilter,
  latencyFilter, setLatencyFilter,
}) {
  return [
    {
      key: 'status',
      label: isZh ? '响应状态' : 'HTTP Status',
      value: statusFilter,
      onChange: setStatusFilter,
      options: [
        { value: 'all', label: isZh ? '全部状态 (2xx/4xx/5xx)' : 'All Statuses' },
        { value: 'success', label: isZh ? '● 仅成功 (2xx)' : 'Success Only' },
        { value: 'error', label: isZh ? '▲ 仅异常（含流中断）' : 'Errors (including stream failures)' },
      ],
    },
    {
      key: 'cache',
      label: isZh ? '前缀缓存' : 'Prompt Cache',
      value: cacheFilter,
      onChange: setCacheFilter,
      options: [
        { value: 'all', label: isZh ? '全部缓存状态' : 'All Cache' },
        { value: 'cached', label: isZh ? '命中前缀缓存 (>0)' : 'Cache Hit' },
        { value: 'uncached', label: isZh ? '未命中缓存 (=0)' : 'Cache Miss' },
      ],
    },
    {
      key: 'latency',
      label: isZh ? '耗时区间' : 'Latency Range',
      value: latencyFilter,
      onChange: setLatencyFilter,
      options: [
        { value: 'all', label: isZh ? '全部耗时区间' : 'All Latencies' },
        { value: 'fast', label: isZh ? '快速请求 (≤1s)' : 'Fast (≤1s)' },
        { value: 'slow', label: isZh ? '慢请求 (>1s)' : 'Slow (>1s)' },
      ],
    },
  ];
}

function FacetSelectorsRow(props) {
  const facets = [...buildEntityFacets(props), ...buildMetricFacets(props)];

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 pt-3 border-t border-light">
      {facets.map(({ key, ...facet }) => (
        <FacetSelect key={key} {...facet} />
      ))}
    </div>
  );
}

export default function LogsFilterPanel(props) {
  return (
    <div className="p-4 bg-surface border border-light rounded-xl shadow-2xs space-y-3 animate-in fade-in">
      {/* Row 1: Time range and matching count */}
      <TimeRangeRow {...props} />

      {/* Row 2: Multi-condition facet selectors */}
      <FacetSelectorsRow {...props} />
    </div>
  );
}
