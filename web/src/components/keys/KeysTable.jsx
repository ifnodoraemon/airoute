import { Key, Plus, Search } from 'lucide-react';
import { SortableTh } from '../TableControls';
import KeysTableRow from './KeysTableRow';
import { COLUMN_CLASS } from './keyGroupHelpers';

export function KeysEmptyState({ onOpenCreateKey, isZh }) {
  return (
    <div className="bg-surface border border-dashed border-light rounded-2xl p-12 text-center flex flex-col items-center justify-center space-y-3">
      <div className="w-10 h-10 rounded-xl bg-subtle border border-light flex items-center justify-center text-secondary shadow-2xs">
        <Key className="w-5 h-5" />
      </div>
      <h4 className="font-semibold text-sm text-primary">
        {isZh ? '暂无 API 密钥' : 'No API Keys'}
      </h4>
      <p className="ui-meta max-w-sm">
        {isZh
          ? 'API 密钥是业务客户端调用大模型网关的身份凭证，创建后即可分配至对应系统使用。'
          : 'API keys authenticate client apps to access the gateway. Create one to get started.'}
      </p>
      <button type="button" onClick={onOpenCreateKey} className="ui-btn-primary mt-2">
        <Plus className="w-3.5 h-3.5" />
        <span>{isZh ? '新建密钥' : 'Create Key'}</span>
      </button>
    </div>
  );
}

export default function KeysTable({
  columns,
  sortedKeys,
  selectedKeyIds,
  setSelectedKeyIds,
  allVisibleSelected,
  sort,
  toggleSort,
  isVisible,
  resetFilters,
  keyIdTooltip,
  copiedKey,
  onCopyKeyId,
  canUserSwitch,
  isAdmin,
  userGuaranteedGroup,
  pricingGroups,
  groupMultipliers,
  handleUpdateKeyGroup,
  onNavigateToDashboard,
  copyCurlSnippet,
  handleToggleKeyStatus,
  setActiveQuickKey,
  handleDeleteKey,
  isZh,
}) {
  const handleToggleRow = (id, checked) => {
    setSelectedKeyIds((prev) => (checked ? [...prev, id] : prev.filter((x) => x !== id)));
  };

  return (
    <div className="ui-card overflow-hidden">
      {sortedKeys.length === 0 ? (
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
          <div className="w-10 h-10 rounded-xl bg-subtle border border-light flex items-center justify-center text-secondary shadow-2xs">
            <Search className="w-5 h-5" />
          </div>
          <h4 className="font-semibold text-sm text-primary">
            {isZh ? '没有匹配的密钥' : 'No matching keys'}
          </h4>
          <p className="ui-meta max-w-sm">
            {isZh
              ? '当前筛选条件下没有密钥，可调整搜索词或状态筛选后重试。'
              : 'No key matches the current search and status filters. Adjust them and try again.'}
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="ui-btn-secondary ui-btn-sm mt-1"
          >
            {isZh ? '清除筛选' : 'Clear filters'}
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse sm:min-w-[760px]">
            <thead>
              <tr className="border-b border-light bg-subtle/70">
                <th scope="col" className="ui-th w-10 text-center">
                  <input
                    type="checkbox"
                    className="rounded border-light text-brand focus:ring-brand cursor-pointer"
                    checked={allVisibleSelected}
                    onChange={(e) => {
                      setSelectedKeyIds(e.target.checked ? sortedKeys.map((k) => k.id) : []);
                    }}
                  />
                </th>
                {columns
                  .filter((col) => isVisible(col.key))
                  .map((col) => (
                    <SortableTh
                      key={col.key}
                      column={col}
                      sort={sort}
                      onSort={toggleSort}
                      className={COLUMN_CLASS[col.key] || ''}
                    />
                  ))}
                <th scope="col" className="ui-th text-right">
                  {isZh ? '操作' : 'Actions'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light/60 text-[13px]">
              {sortedKeys.map((k) => (
                <KeysTableRow
                  key={k.id}
                  keyItem={k}
                  isSelected={selectedKeyIds.includes(k.id)}
                  onToggleSelect={handleToggleRow}
                  isVisible={isVisible}
                  keyIdTooltip={keyIdTooltip}
                  copiedKey={copiedKey}
                  onCopyKeyId={onCopyKeyId}
                  canUserSwitch={canUserSwitch}
                  isAdmin={isAdmin}
                  userGuaranteedGroup={userGuaranteedGroup}
                  pricingGroups={pricingGroups}
                  groupMultipliers={groupMultipliers}
                  handleUpdateKeyGroup={handleUpdateKeyGroup}
                  onNavigateToDashboard={onNavigateToDashboard}
                  copyCurlSnippet={copyCurlSnippet}
                  handleToggleKeyStatus={handleToggleKeyStatus}
                  setActiveQuickKey={setActiveQuickKey}
                  handleDeleteKey={handleDeleteKey}
                  isZh={isZh}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
