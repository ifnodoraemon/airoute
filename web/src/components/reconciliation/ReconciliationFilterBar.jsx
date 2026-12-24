import { Calendar, Search } from 'lucide-react';
import ReconciliationFilterChips from './ReconciliationFilterChips';

function getPeriodPresets(isZh) {
  return [
    { id: 'all', label: isZh ? '全量历史' : 'All Time' },
    { id: 'today', label: isZh ? '今日' : 'Today' },
    { id: 'yesterday', label: isZh ? '昨日' : 'Yesterday' },
    { id: '7d', label: isZh ? '近7天' : 'Last 7 Days' },
    { id: 'month', label: isZh ? '本月' : 'This Month' },
    { id: 'custom', label: isZh ? '自定义' : 'Custom' },
  ];
}

function CustomPeriodInputs({ customStart, setCustomStart, customEnd, setCustomEnd, onQuery, isZh }) {
  return (
    <div className="flex max-w-full flex-wrap items-center gap-1.5 animate-in fade-in">
      <input
        type="text"
        value={customStart}
        onChange={(e) => setCustomStart(e.target.value)}
        placeholder="YYYY-MM-DD 00:00:00"
        className="ui-field px-2.5 py-1 text-xs w-44 font-mono shadow-xs"
      />
      <span className="text-secondary">{isZh ? '至' : 'to'}</span>
      <input
        type="text"
        value={customEnd}
        onChange={(e) => setCustomEnd(e.target.value)}
        placeholder="YYYY-MM-DD 23:59:59"
        className="ui-field px-2.5 py-1 text-xs w-44 font-mono shadow-xs"
      />
      <button type="button" onClick={onQuery} className="ui-btn-primary ui-btn-sm">
        {isZh ? '查询' : 'Query'}
      </button>
    </div>
  );
}

function PeriodPresetRow({
  timePreset,
  setTimePreset,
  customStart,
  setCustomStart,
  customEnd,
  setCustomEnd,
  onQuery,
  matchedCount,
  totalCount,
  isZh,
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-secondary font-medium flex items-center space-x-1">
          <Calendar className="w-3.5 h-3.5 text-secondary" />
          <span>{isZh ? '对账周期:' : 'Period:'}</span>
        </span>
        <div className="inline-flex max-w-full flex-wrap bg-subtle p-0.5 rounded-lg border border-light">
          {getPeriodPresets(isZh).map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setTimePreset(preset.id)}
              className={`px-3 py-1 rounded-md text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
                timePreset === preset.id
                  ? 'bg-surface text-brand-active shadow-xs font-semibold'
                  : 'text-secondary hover:text-primary'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>

        {timePreset === 'custom' && (
          <CustomPeriodInputs
            customStart={customStart}
            setCustomStart={setCustomStart}
            customEnd={customEnd}
            setCustomEnd={setCustomEnd}
            onQuery={onQuery}
            isZh={isZh}
          />
        )}
      </div>

      <div className="ui-meta font-mono tabular-nums">
        {isZh
          ? `匹配到 ${matchedCount} / 共 ${totalCount} 家供应商`
          : `Showing ${matchedCount} of ${totalCount} suppliers`}
      </div>
    </div>
  );
}

function FilterSelectField({ label, value, onChange, className = '', children }) {
  return (
    <div>
      <label className="ui-label-sm">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`ui-field ui-field-sm cursor-pointer ${className}`.trim()}
      >
        {children}
      </select>
    </div>
  );
}

function ReconciliationFilterFields({
  report,
  allModelsList,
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
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-2.5 text-xs pt-1 border-t border-light">
      <FilterSelectField label={isZh ? '供应商渠道' : 'Supplier'} value={channelFilter} onChange={setChannelFilter}>
        <option value="all">{isZh ? '全部服务商 (汇总)' : 'All Suppliers'}</option>
        {report?.suppliers?.map((s) => (
          <option key={s.channel_name} value={s.channel_name}>
            {s.channel_name} ({s.channel_type || 'openai'})
          </option>
        ))}
      </FilterSelectField>
      <FilterSelectField label={isZh ? '模型维度' : 'Model'} value={modelFilter} onChange={setModelFilter} className="font-mono">
        <option value="all">{isZh ? '全部模型 (所有流量)' : 'All Models'}</option>
        {allModelsList.map((m) => (
          <option key={m} value={m}>{m}</option>
        ))}
      </FilterSelectField>
      <FilterSelectField label={isZh ? '接入状态' : 'Channel Status'} value={channelStatusFilter} onChange={setChannelStatusFilter}>
        <option value="all">{isZh ? '全部接入状态' : 'All Statuses'}</option>
        <option value="active">{isZh ? '在用服务商 (Active)' : 'Active Only'}</option>
        <option value="disabled">{isZh ? '停用服务商 (Disabled)' : 'Disabled Only'}</option>
        <option value="deleted">{isZh ? '已下架服务商 (Deleted)' : 'Deleted Only'}</option>
      </FilterSelectField>
      <FilterSelectField label={isZh ? '流量与健康' : 'Traffic Activity'} value={trafficStatusFilter} onChange={setTrafficStatusFilter}>
        <option value="all">{isZh ? '全部调用分布' : 'All Traffic'}</option>
        <option value="has_traffic">{isZh ? '有调用量 (>0)' : 'Traffic > 0'}</option>
        <option value="no_traffic">{isZh ? '零调用量 (=0)' : 'Zero Traffic'}</option>
        <option value="has_errors">{isZh ? '存在失败调用 (Failures > 0)' : 'With Failures'}</option>
      </FilterSelectField>
      <div>
        <label className="ui-label-sm">{isZh ? '关键字搜索' : 'Search Query'}</label>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-secondary absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isZh ? '渠道 / 引擎 / 端点 / 模型...' : 'Channel, engine, url...'}
            className="ui-field ui-field-sm pl-8"
          />
        </div>
      </div>
    </div>
  );
}

export default function ReconciliationFilterBar(props) {
  const { report, matchedCount, hasActiveFilters, isZh } = props;
  return (
    <div className="ui-card p-4 space-y-3">
      <PeriodPresetRow
        timePreset={props.timePreset}
        setTimePreset={props.setTimePreset}
        customStart={props.customStart}
        setCustomStart={props.setCustomStart}
        customEnd={props.customEnd}
        setCustomEnd={props.setCustomEnd}
        onQuery={props.onQuery}
        matchedCount={matchedCount}
        totalCount={(report?.suppliers || []).length}
        isZh={isZh}
      />

      <ReconciliationFilterFields
        report={report}
        allModelsList={props.allModelsList}
        channelFilter={props.channelFilter}
        setChannelFilter={props.setChannelFilter}
        modelFilter={props.modelFilter}
        setModelFilter={props.setModelFilter}
        channelStatusFilter={props.channelStatusFilter}
        setChannelStatusFilter={props.setChannelStatusFilter}
        trafficStatusFilter={props.trafficStatusFilter}
        setTrafficStatusFilter={props.setTrafficStatusFilter}
        searchQuery={props.searchQuery}
        setSearchQuery={props.setSearchQuery}
        isZh={isZh}
      />

      {hasActiveFilters && (
        <ReconciliationFilterChips
          timePreset={props.timePreset}
          setTimePreset={props.setTimePreset}
          channelFilter={props.channelFilter}
          setChannelFilter={props.setChannelFilter}
          modelFilter={props.modelFilter}
          setModelFilter={props.setModelFilter}
          channelStatusFilter={props.channelStatusFilter}
          setChannelStatusFilter={props.setChannelStatusFilter}
          trafficStatusFilter={props.trafficStatusFilter}
          setTrafficStatusFilter={props.setTrafficStatusFilter}
          searchQuery={props.searchQuery}
          setSearchQuery={props.setSearchQuery}
          onResetFilters={props.onResetFilters}
          isZh={isZh}
        />
      )}
    </div>
  );
}
