import { RefreshCw, AlertCircle, Clock, Info } from 'lucide-react';
import PricingRateTable from './PricingRateTable';

function PricingFilterBar({
  availableGroups, groupFilter, isZh, localGroupMultipliers, prices,
  setGroupFilter, setSelectedKeys, setTierPreviewGroup, tierPreviewGroup,
}) {
  const tabs = [
    { id: 'all', label: isZh ? '全部规则' : 'All Rules' },
    ...availableGroups.map(g => ({
      id: g,
      label: g === 'default'
        ? (isZh ? '默认组 (default)' : 'Default (default)')
        : g === 'vip'
          ? (isZh ? 'VIP组 (vip)' : 'VIP (vip)')
          : g === 'enterprise'
            ? (isZh ? '企业组 (enterprise)' : 'Enterprise (enterprise)')
            : `${g} ${isZh ? '组' : 'Tier'}`,
    })),
  ];
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 px-6 pt-5 pb-3 border-b border-light">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-secondary font-medium mr-1">{isZh ? '价格分组:' : 'Price Group:'}</span>
        {tabs.map(tab => {
          const count = tab.id === 'all' ? prices.length : prices.filter(p => (p.group_name || 'default') === tab.id).length;
          const isActive = groupFilter === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => { setGroupFilter(tab.id); setSelectedKeys([]); }}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer flex items-center space-x-1.5 ${
                isActive ? 'bg-brand text-white shadow-xs' : 'bg-subtle text-secondary hover:text-primary'
              }`}
            >
              <span>{tab.label}</span>
              <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${isActive ? 'bg-white/20 text-white' : 'bg-surface border border-light text-secondary'}`}>
                {count}
              </span>
            </button>
          );
        })}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-xs text-secondary font-medium whitespace-nowrap">{isZh ? '折算预览' : 'Preview Tier'}</span>
        <select value={tierPreviewGroup} onChange={(e) => setTierPreviewGroup(e.target.value)} className="ui-field ui-field-sm text-xs font-semibold w-auto cursor-pointer">
          <option value="default">{isZh ? '默认客户定价 (1.0x)' : 'Default Customer Rate (1.0x)'}</option>
          {Object.entries(localGroupMultipliers).filter(([g]) => g !== 'default').map(([g, mult]) => (
            <option key={g} value={g}>
              {g === 'vip' ? (isZh ? `VIP组 (${mult}x · ${Math.round(mult * 10)}折)` : `VIP (${mult}x)`)
                : g === 'enterprise' ? (isZh ? `企业组 (${mult}x)` : `Enterprise (${mult}x)`)
                : `${g} (${mult}x)`}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

function PricingAlerts({
  isWeekend, isZh, serverTime, serverWeekday, setCurrentTab, setEditingPrice, setFormData, setShowModal,
  unpricedRoutes, unroutedPrices,
}) {
  if (!unpricedRoutes.length && !unroutedPrices.length && !serverTime && !serverWeekday) return null;
  return (
    <div className="space-y-2 px-6 pt-4 text-xs">
      {unpricedRoutes.length > 0 && (
        <div className="p-2.5 rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/70 dark:bg-amber-950/30 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center space-x-2 text-amber-900 dark:text-amber-200 min-w-0">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="truncate">
              {isZh
                ? `${unpricedRoutes.length} 个模型路由未配置专属定价（如 ${unpricedRoutes.slice(0, 2).map(r => r.model).join('、')}${unpricedRoutes.length > 2 ? ' 等' : ''}），当前按系统基准价计费。`
                : `${unpricedRoutes.length} active model routes lack custom pricing rules and fallback to baseline rates.`}
            </span>
          </div>
          <button
            type="button"
            onClick={() => { setFormData(prev => ({ ...prev, model: unpricedRoutes[0].model })); setEditingPrice(null); setShowModal(true); }}
            className="ui-btn-primary ui-btn-sm shrink-0"
          >
            {isZh ? `立即配置` : `Configure`}
          </button>
        </div>
      )}
      {unroutedPrices.length > 0 && (
        <div className="p-2.5 rounded-lg border border-brand/25 bg-brand-selected/60 flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center space-x-2 text-primary min-w-0">
            <Info className="w-4 h-4 text-brand-active shrink-0" />
            <span className="truncate">
              {isZh
                ? `${unroutedPrices.length} 个模型已配置费率但尚未挂载上游路由渠道（如 ${unroutedPrices.slice(0, 2).map(p => p.model).join('、')}）。`
                : `${unroutedPrices.length} models have pricing configured but no upstream channel routes mounted.`}
            </span>
          </div>
          <button type="button" onClick={() => setCurrentTab && setCurrentTab('models')} className="ui-btn-secondary ui-btn-sm shrink-0">
            {isZh ? '前往模型路由' : 'Go to Model Routes'}
          </button>
        </div>
      )}
      {(serverTime || serverWeekday) && (
        <div className="flex items-center gap-1.5 text-secondary">
          <Clock className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isZh ? '计费服务器时间' : 'Billing server time'}: {serverWeekday} {serverTime}
            {isWeekend ? (isZh ? '（周末）' : ' (weekend)') : ''} · {isZh ? '离峰判定以服务器时区为准' : 'Off-peak uses the server time zone'}
          </span>
        </div>
      )}
    </div>
  );
}

export default function PricingModels({
  availableGroups, filteredPrices, formatDaysLabel, getGroupBadge, groupFilter, handleDelete, handleOpenEdit,
  isAdmin, isWeekend, isZh, loading, localGroupMultipliers, mountedRouteModels, platformModels, prices,
  selectedKeys, serverTime, serverWeekday, setCurrentTab, setEditingPrice, setFormData, setGroupFilter,
  setSelectedKeys, setShowModal, setTierPreviewGroup, tierPreviewGroup, unpricedRoutes,
  unroutedPrices
}) {
  return (
    <div className="space-y-4">
      <div className="ui-card overflow-hidden">
        <PricingFilterBar {...{ availableGroups, groupFilter, isZh, localGroupMultipliers, prices, setGroupFilter, setSelectedKeys, setTierPreviewGroup, tierPreviewGroup }} />
        <PricingAlerts {...{ isWeekend, isZh, serverTime, serverWeekday, setCurrentTab, setEditingPrice, setFormData, setShowModal, unpricedRoutes, unroutedPrices }} />
        {loading && prices.length === 0 ? (
          <div className="p-12 text-center text-secondary text-xs flex items-center justify-center space-x-2">
            <RefreshCw className="w-4 h-4 animate-spin text-brand-active" />
            <span>{isZh ? '加载费率规则中...' : 'Loading pricing rules...'}</span>
          </div>
        ) : filteredPrices.length === 0 ? (
          <div className="p-12 text-center text-secondary text-xs">
            {prices.length === 0
              ? (isZh ? '暂无配置的定价规则，点击上方「新建定价规则」进行添加' : 'No pricing rules configured. Click "New Pricing Rule" above to create one.')
              : (isZh ? '当前分组下暂无定价规则，点击上方「新建定价规则」添加' : 'No pricing rules in this group. Click "New Pricing Rule" to add.')}
          </div>
        ) : (
          <PricingRateTable {...{
            filteredPrices, formatDaysLabel, getGroupBadge, handleDelete, handleOpenEdit, isAdmin, isZh,
            localGroupMultipliers, mountedRouteModels, platformModels, prices, selectedKeys, setCurrentTab,
            setSelectedKeys, tierPreviewGroup
          }} />
        )}
      </div>
    </div>
  );
}
