import { Filter, X, RotateCcw } from 'lucide-react';

function buildTrafficLabel(trafficStatusFilter, isZh) {
  if (trafficStatusFilter === 'has_traffic') return isZh ? '有调用量' : 'Has Traffic';
  if (trafficStatusFilter === 'no_traffic') return isZh ? '零调用量' : 'No Traffic';
  return isZh ? '存在失败调用' : 'Has Errors';
}

const BRAND_CHIP = 'bg-brand-selected text-brand-active border-brand/20';
const NEUTRAL_CHIP = 'bg-subtle text-secondary border-light';
const AMBER_CHIP =
  'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border-amber-200/70 dark:border-amber-800';

function buildActiveFilterChips({
  timePreset,
  setTimePreset,
  channelFilter,
  setChannelFilter,
  modelFilter,
  setModelFilter,
  channelStatusFilter,
  setChannelStatusFilter,
  trafficStatusFilter,
  setTrafficStatusFilter,
  searchQuery,
  setSearchQuery,
  isZh,
}) {
  return [
    timePreset !== 'all' && {
      key: 'period',
      label: `${isZh ? '周期:' : 'Period:'} ${timePreset}`,
      className: BRAND_CHIP,
      onRemove: () => setTimePreset('all'),
    },
    channelFilter !== 'all' && {
      key: 'channel',
      label: `${isZh ? '渠道:' : 'Channel:'} ${channelFilter}`,
      className: BRAND_CHIP,
      onRemove: () => setChannelFilter('all'),
    },
    modelFilter !== 'all' && {
      key: 'model',
      label: `${isZh ? '模型:' : 'Model:'} ${modelFilter}`,
      className: `${BRAND_CHIP} font-mono`,
      onRemove: () => setModelFilter('all'),
    },
    channelStatusFilter !== 'all' && {
      key: 'status',
      label: `${isZh ? '状态:' : 'Status:'} ${channelStatusFilter}`,
      className: NEUTRAL_CHIP,
      onRemove: () => setChannelStatusFilter('all'),
    },
    trafficStatusFilter !== 'all' && {
      key: 'traffic',
      label: buildTrafficLabel(trafficStatusFilter, isZh),
      className: AMBER_CHIP,
      onRemove: () => setTrafficStatusFilter('all'),
    },
    searchQuery.trim() !== '' && {
      key: 'search',
      label: `"${searchQuery}"`,
      className: NEUTRAL_CHIP,
      onRemove: () => setSearchQuery(''),
    },
  ].filter(Boolean);
}

export default function ReconciliationFilterChips(props) {
  const { onResetFilters, isZh } = props;
  const chips = buildActiveFilterChips(props);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-light animate-in fade-in">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="ui-meta font-medium flex items-center space-x-1 mr-1">
          <Filter className="w-3 h-3 text-brand-active" />
          <span>{isZh ? '已生效筛选条件:' : 'Active Filters:'}</span>
        </span>
        {chips.map((chip) => (
          <span
            key={chip.key}
            className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md border text-xs ${chip.className}`}
          >
            <span>{chip.label}</span>
            <button
              type="button"
              onClick={chip.onRemove}
              aria-label={isZh ? `移除筛选 ${chip.label}` : `Remove filter ${chip.label}`}
              className="hover:text-rose-500 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            >
              <X className="w-2.5 h-2.5" />
            </button>
          </span>
        ))}
      </div>

      <button
        type="button"
        onClick={onResetFilters}
        className="text-xs text-secondary hover:text-rose-600 dark:hover:text-rose-400 font-medium inline-flex items-center space-x-1 cursor-pointer transition rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      >
        <RotateCcw className="w-3 h-3" />
        <span>{isZh ? '重置所有筛选' : 'Reset All'}</span>
      </button>
    </div>
  );
}
