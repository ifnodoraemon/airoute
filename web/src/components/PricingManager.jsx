import { formatDaysLabel, checkSlotsOverlap, parseSlotsFromPrice } from '../lib/pricingSlots';
export { checkSlotsOverlap } from '../lib/pricingSlots';
import usePricingMutations from '../hooks/usePricingMutations';
import usePricingEditor from '../hooks/usePricingEditor';
import usePricingModels from '../hooks/usePricingModels';
import usePricingGroups from '../hooks/usePricingGroups';
import usePricingData from '../hooks/usePricingData';
import usePricingState from '../hooks/usePricingState';
import PricingNavigation from './PricingNavigation';
import PricingModels from './PricingModels';
import PricingEditor from './PricingEditor';

import PricingGroupTiers from './PricingGroupTiers';

import { Plus, RefreshCw, Trash2 } from 'lucide-react';

import SupplierCostPanel from './SupplierCostPanel';
import ModelSetupGuide from './ModelSetupGuide';

function PricingHeader({ isAdmin, isZh, loading, handleOpenAdd, fetchPrices }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
      <div>
        <h1 className="ui-page-title">{isZh ? '模型定价' : 'Model Pricing'}</h1>
        <p className="ui-page-subtitle">
          {isZh
            ? (isAdmin ? '管理对外售价、客户分组折扣与渠道采购报价' : '查看对外费率和客户分组折扣')
            : 'Manage customer prices, group discounts and channel purchase quotes'}
        </p>
      </div>
      <div className="flex items-center space-x-2 shrink-0">
        {isAdmin && (
          <button onClick={handleOpenAdd} className="ui-btn-primary">
            <Plus className="w-3.5 h-3.5" />
            <span>{isZh ? '新建定价规则' : 'New Pricing Rule'}</span>
          </button>
        )}
        <button onClick={fetchPrices} disabled={loading} className="ui-btn-secondary p-2" aria-label={isZh ? '刷新费率' : 'Refresh'} title={isZh ? '刷新费率' : 'Refresh'}>
          <RefreshCw className={`w-3.5 h-3.5 text-secondary ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    </div>
  );
}

function PricingBatchBar({ isZh, selectedCount, handleBatchDelete, onClear }) {
  return (
    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between bg-brand-selected border border-brand/30 px-4 py-2.5 rounded-xl animate-in fade-in gap-3">
      <div className="flex items-center space-x-2 text-xs font-semibold text-brand-active">
        <span>{isZh ? `已选中 ${selectedCount} 个模型定价规则` : `${selectedCount} pricing rule(s) selected`}</span>
      </div>
      <div className="flex items-center space-x-2">
        <button onClick={handleBatchDelete} className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-medium shadow-xs transition flex items-center space-x-1 cursor-pointer">
          <Trash2 className="w-3.5 h-3.5" />
          <span>{isZh ? '批量删除' : 'Delete Selected'}</span>
        </button>
        <button onClick={onClear} className="ui-btn-secondary ui-btn-sm">{isZh ? '取消选择' : 'Deselect'}</button>
      </div>
    </div>
  );
}

function usePricingController({ adminFetch, showToast, isAdmin, isZh, modelRoutes, groupMultipliers, onUpdateGroupMultipliers }) {
  const state = usePricingState({ groupMultipliers, isAdmin, isZh });
  const data = usePricingData({
    adminFetch, groupMultipliers, isZh, localGroupMultipliers: state.localGroupMultipliers,
    prices: state.prices, setIsWeekend: state.setIsWeekend, setLoading: state.setLoading,
    setLocalGroupMultipliers: state.setLocalGroupMultipliers, setPlatformModels: state.setPlatformModels,
    setPrices: state.setPrices, setServerTime: state.setServerTime, setServerWeekday: state.setServerWeekday, showToast,
  });
  const groups = usePricingGroups({
    adminFetch, isZh, localGroupMultipliers: state.localGroupMultipliers,
    newGroupInputKey: state.newGroupInputKey, newGroupInputMultiplier: state.newGroupInputMultiplier,
    onUpdateGroupMultipliers, setLocalGroupMultipliers: state.setLocalGroupMultipliers,
    setNewGroupInputKey: state.setNewGroupInputKey, setNewGroupInputMultiplier: state.setNewGroupInputMultiplier,
    setSavingGroups: state.setSavingGroups, setShowAddGroupModal: state.setShowAddGroupModal, showToast,
  });
  const models = usePricingModels({
    formData: state.formData, groupFilter: state.groupFilter, isZh, modelRoutes,
    platformModels: state.platformModels, prices: state.prices,
  });
  const editor = usePricingEditor({
    fetchPrices: data.fetchPrices, formData: state.formData, groupFilter: state.groupFilter, isZh,
    parseSlotsFromPrice, setEditingPrice: state.setEditingPrice, setFormData: state.setFormData,
    setFormError: state.setFormError, setShowModal: state.setShowModal,
  });
  const mutations = usePricingMutations({
    adminFetch, checkSlotsOverlap, fetchPrices: data.fetchPrices, formData: state.formData, isZh,
    selectedKeys: state.selectedKeys, setFormError: state.setFormError, setSaving: state.setSaving,
    setSelectedKeys: state.setSelectedKeys, setShowModal: state.setShowModal, showToast,
  });
  return { state, data, groups, models, editor, mutations };
}

export default function PricingManager({
  adminFetch, showToast, isAdmin = true, lang = 'zh', modelRoutes = [],
  channels = [], setCurrentTab, groupMultipliers, onUpdateGroupMultipliers,
}) {
  const isZh = lang === 'zh';
  const { state, data, groups, models, editor, mutations } = usePricingController({
    adminFetch, showToast, isAdmin, isZh, modelRoutes, groupMultipliers, onUpdateGroupMultipliers,
  });
  return (
    <div className="space-y-6 animate-in fade-in">
      <PricingHeader isAdmin={isAdmin} isZh={isZh} loading={state.loading} handleOpenAdd={editor.handleOpenAdd} fetchPrices={data.fetchPrices} />
      {isAdmin && <ModelSetupGuide lang={lang} />}
      <PricingNavigation isAdmin={isAdmin} isZh={isZh} localGroupMultipliers={state.localGroupMultipliers} prices={state.prices} pricingSubTab={state.pricingSubTab} setPricingSubTab={state.setPricingSubTab} />
      {isAdmin && state.selectedKeys.length > 0 && (
        <PricingBatchBar isZh={isZh} selectedCount={state.selectedKeys.length} handleBatchDelete={mutations.handleBatchDelete} onClear={() => state.setSelectedKeys([])} />
      )}
      {state.pricingSubTab === 'models' && (
        <PricingModels {...state} {...data} {...models} {...editor} {...mutations} formatDaysLabel={formatDaysLabel} isAdmin={isAdmin} isZh={isZh} setCurrentTab={setCurrentTab} />
      )}
      {state.pricingSubTab === 'groups' && (
        <PricingGroupTiers {...state} {...groups} getGroupBadge={models.getGroupBadge} isAdmin={isAdmin} isZh={isZh} />
      )}
      {isAdmin && state.pricingSubTab === 'suppliers' && (
        <SupplierCostPanel
          adminFetch={adminFetch} showToast={showToast} lang={lang} prices={state.prices}
          channels={channels} modelRoutes={modelRoutes} focusChannel={state.pricingFilters.channel}
          focusModel={state.pricingFilters.model} onClearTarget={() => state.setPricingFilters({ channel: '', model: '' })}
        />
      )}
      {state.showModal && (
        <PricingEditor {...state} {...data} {...models} {...editor} {...mutations} formatDaysLabel={formatDaysLabel} isZh={isZh} lang={lang} />
      )}
    </div>
  );
}
