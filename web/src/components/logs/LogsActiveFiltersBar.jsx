import { Filter, RotateCcw, X } from 'lucide-react';
import { correlationFilterLabel } from '../../lib/logsQueryParams';

const FOCUS_RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35';

const CHIP_TONES = {
  brand: 'bg-brand-selected text-brand-active border border-brand/25',
  neutral: 'bg-subtle text-primary border border-light',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30',
};

function buildFacetChips({
  isZh,
  modelFilter,
  setModelFilter,
  channelFilter,
  setChannelFilter,
  statusFilter,
  setStatusFilter,
  cacheFilter,
  setCacheFilter,
  latencyFilter,
  setLatencyFilter,
}) {
  return [
    modelFilter !== 'all' && {
      key: 'model',
      label: `${isZh ? '模型:' : 'Model:'} ${modelFilter}`,
      clearTitle: isZh ? '清除模型筛选' : 'Clear model filter',
      tone: CHIP_TONES.brand,
      mono: true,
      onClear: () => setModelFilter('all'),
    },
    channelFilter !== 'all' && {
      key: 'channel',
      label: `${isZh ? '渠道:' : 'Channel:'} ${channelFilter}`,
      clearTitle: isZh ? '清除渠道筛选' : 'Clear channel filter',
      tone: CHIP_TONES.brand,
      onClear: () => setChannelFilter('all'),
    },
    statusFilter !== 'all' && {
      key: 'status',
      label: statusFilter === 'success'
        ? (isZh ? '状态: 成功' : 'Status: Success')
        : (isZh ? '状态: 异常' : 'Status: Error'),
      clearTitle: isZh ? '清除状态筛选' : 'Clear status filter',
      tone: CHIP_TONES.neutral,
      onClear: () => setStatusFilter('all'),
    },
    cacheFilter !== 'all' && {
      key: 'cache',
      label: cacheFilter === 'cached'
        ? (isZh ? '命中缓存' : 'Cached')
        : (isZh ? '未命中' : 'Uncached'),
      clearTitle: isZh ? '清除缓存筛选' : 'Clear cache filter',
      tone: CHIP_TONES.amber,
      onClear: () => setCacheFilter('all'),
    },
    latencyFilter !== 'all' && {
      key: 'latency',
      label: latencyFilter === 'fast' ? '≤1s' : '>1s',
      clearTitle: isZh ? '清除耗时筛选' : 'Clear latency filter',
      tone: CHIP_TONES.neutral,
      mono: true,
      onClear: () => setLatencyFilter('all'),
    },
  ];
}

function buildContextChips({
  isZh,
  timeRange,
  setTimeRange,
  logFilter,
  setLogFilter,
  sessionFilter,
  correlationType = 'session_id',
  setSessionFilter,
}) {
  const timeRangeLabels = {
    '1h': isZh ? '近 1 小时' : 'Last 1h',
    today: isZh ? '今天' : 'Today',
    '7d': isZh ? '近 7 天' : 'Last 7d',
    custom: isZh ? '自定义区间' : 'Custom range',
  };

  return [
    timeRange !== 'all' && {
      key: 'time',
      label: `${isZh ? '时间:' : 'Time:'} ${timeRangeLabels[timeRange] || timeRange}`,
      clearTitle: isZh ? '清除时间筛选' : 'Clear time filter',
      tone: CHIP_TONES.neutral,
      onClear: () => setTimeRange('all'),
    },
    Boolean(logFilter) && {
      key: 'keyword',
      label: `"${logFilter}"`,
      clearTitle: isZh ? '清除关键词' : 'Clear keyword',
      tone: CHIP_TONES.neutral,
      onClear: () => setLogFilter(''),
    },
    Boolean(sessionFilter) && {
      key: 'session',
      label: `${correlationFilterLabel(correlationType, isZh)}: ${sessionFilter}`,
      clearTitle: isZh ? '清除关联筛选' : 'Clear correlation filter',
      tone: CHIP_TONES.brand,
      mono: true,
      onClear: () => setSessionFilter(''),
    },
  ];
}

export default function LogsActiveFiltersBar(props) {
  const { isZh, totalActiveFilterCount, onResetFilters } = props;
  const chips = [...buildFacetChips(props), ...buildContextChips(props)].filter(Boolean);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 animate-in fade-in">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="ui-meta font-medium flex items-center space-x-1 mr-1">
          <Filter className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? `已生效条件 (${totalActiveFilterCount}):` : `Active filters (${totalActiveFilterCount}):`}</span>
        </span>

        {chips.map((chip) => (
          <span
            key={chip.key}
            className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-xs ${chip.tone} ${chip.mono ? 'font-mono' : ''}`}
          >
            <span>{chip.label}</span>
            <button
              type="button"
              onClick={chip.onClear}
              className={`hover:text-rose-500 cursor-pointer rounded ${FOCUS_RING}`}
              title={chip.clearTitle}
              aria-label={chip.clearTitle}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={onResetFilters}
        className="ui-btn ui-btn-ghost ui-btn-sm shrink-0"
      >
        <RotateCcw className="w-3.5 h-3.5" />
        <span>{isZh ? '清除筛选' : 'Clear filters'}</span>
      </button>
    </div>
  );
}
