import { Plus, Sliders } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import { AddGroupTierModal, GroupTierCard } from './PricingGroupTiersParts';

function GroupTiersBanner({ isAdmin, isZh, savingGroups, handleSaveGroupMultipliers, setShowAddGroupModal }) {
  return (
    <div className="bg-surface border border-light rounded-xl p-5 shadow-xs">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center space-x-2 text-primary font-semibold text-sm">
            <Sliders className="w-4 h-4 text-brand-active shrink-0" />
            <span>{isZh ? '业务客户分组体系' : 'Group Discount & Tier Pricing'}</span>
          </div>
          <div className="text-xs text-secondary font-mono">
            {isZh
              ? '扣费公式: 实际调用单价 = 默认对外单价 × 密钥所属分组倍率 (× 闲时时段折扣)'
              : 'Charge Formula: Base Model Rate * Group Multiplier (* Off-Peak Discount)'}
          </div>
        </div>
        {isAdmin && (
          <div className="flex items-center space-x-2 shrink-0">
            <button type="button" onClick={() => setShowAddGroupModal(true)} className="ui-btn-secondary ui-btn-sm">
              <Plus className="w-3.5 h-3.5" />
              <span>{isZh ? '新建分组' : 'New Group Tier'}</span>
            </button>
            <button type="button" disabled={savingGroups} onClick={() => handleSaveGroupMultipliers()} className="ui-btn-primary ui-btn-sm disabled:opacity-50">
              <span>{savingGroups ? (isZh ? '保存中...' : 'Saving...') : (isZh ? '保存全部倍率' : 'Save Multipliers')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function PricingGroupTiers({
  getGroupBadge, handleCreateNewGroupTier, handleDeleteGroupTier, handleSaveGroupMultipliers,
  handleUpdateSingleMultiplier, isAdmin, isZh, localGroupMultipliers, newGroupInputKey,
  newGroupInputMultiplier, savingGroups, setNewGroupInputKey, setNewGroupInputMultiplier,
  setShowAddGroupModal, showAddGroupModal
}) {
  useModalA11y(!!showAddGroupModal, () => setShowAddGroupModal(false));
  return (
    <div className="space-y-6">
      <GroupTiersBanner {...{ isAdmin, isZh, savingGroups, handleSaveGroupMultipliers, setShowAddGroupModal }} />
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {Object.entries(localGroupMultipliers).map(([grp, mult]) => (
          <GroupTierCard
            key={grp} grp={grp} mult={mult} getGroupBadge={getGroupBadge}
            handleDeleteGroupTier={handleDeleteGroupTier} handleUpdateSingleMultiplier={handleUpdateSingleMultiplier}
            isAdmin={isAdmin} isZh={isZh}
          />
        ))}
      </div>
      {showAddGroupModal && (
        <AddGroupTierModal
          handleCreateNewGroupTier={handleCreateNewGroupTier} isZh={isZh}
          newGroupInputKey={newGroupInputKey} newGroupInputMultiplier={newGroupInputMultiplier}
          setNewGroupInputKey={setNewGroupInputKey} setNewGroupInputMultiplier={setNewGroupInputMultiplier}
          setShowAddGroupModal={setShowAddGroupModal}
        />
      )}
    </div>
  );
}
