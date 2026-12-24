import { getGatewayOrigin } from '../config';
import { availableKeyModels } from '../lib/keyModels';
import { inferClientModality } from '../lib/modelModality';
import { keyDisplayRef } from '../lib/apiKey';
import KeysToolbar, { KeysBatchBar } from './keys/KeysToolbar';
import KeysTable, { KeysEmptyState } from './keys/KeysTable';

export function buildKeysColumns(isZh, keyIdTooltip) {
  return [
    { key: 'name', label: isZh ? '密钥别名' : 'Key Name', sortValue: (k) => k.tenant_id || '' },
    { key: 'token', label: isZh ? '密钥 ID' : 'Key ID', sortable: false, tooltip: keyIdTooltip },
    { key: 'group', label: isZh ? '计费分组' : 'Pricing Group', sortValue: (k) => (k.group_name || 'default').toLowerCase() },
    { key: 'usage', label: isZh ? '已用额度' : 'Spent', sortValue: (k) => Number(k.used_cost || 0) },
    { key: 'budget', label: isZh ? '预算上限' : 'Budget Cap', sortValue: (k) => (Number(k.budget) > 0 ? Number(k.budget) : Number.MAX_SAFE_INTEGER) },
    { key: 'models', label: isZh ? '授权模型范围' : 'Allowed Models', sortValue: (k) => (k.allowed_models || []).length },
    { key: 'rpm', label: isZh ? '速率限流' : 'Rate Limit', sortValue: (k) => (Number(k.rpm) > 0 ? Number(k.rpm) : Number.MAX_SAFE_INTEGER) },
    { key: 'status', label: isZh ? '状态' : 'Status', sortValue: (k) => (k.status === 'disabled' ? 1 : 0) },
  ];
}

export function filterKeysList(keys, statusFilter, searchQuery) {
  const q = searchQuery.trim().toLowerCase();
  return keys.filter((k) => {
    if (statusFilter !== 'all' && k.status !== statusFilter) return false;
    if (!q) return true;
    return (
      (k.tenant_id || '').toLowerCase().includes(q) ||
      (k.key_id || '').toLowerCase().includes(q) ||
      (k.group_name || '').toLowerCase().includes(q)
    );
  });
}

export async function copyKeyCurlSnippet({ key, models, copyToClipboard, showToast, isZh }) {
  const model = availableKeyModels(key, models).find((name) => inferClientModality(name) === 'chat');
  if (!model) {
    showToast?.(
      isZh
        ? '该密钥暂无可用聊天模型，请检查授权范围和模型配置'
        : 'No available chat model for this key. Check model access and configuration.',
      'warning'
    );
    return;
  }
  const keyId = keyDisplayRef(key);
  const origin = getGatewayOrigin();
  const curl = `# key id: ${keyId}\ncurl ${origin}/v1/chat/completions \\
  -H "Content-Type: application/json" \\
  -H "Authorization: Bearer <YOUR_API_KEY>" \\
  -d '{
    "model": "${model}",
    "messages": [{"role": "user", "content": "Hello Airoute!"}]
  }'`;
  const copied = await copyToClipboard(curl);
  if (copied === false) {
    showToast?.(
      isZh
        ? 'cURL 示例复制失败，请手动选中并复制'
        : 'Could not copy the cURL example — select it and copy manually',
      'error'
    );
    return;
  }
  showToast?.(isZh ? 'cURL 调用示例已复制到剪贴板' : 'cURL example copied to clipboard', 'success');
}

export function KeysViewContent({ viewProps, controls, columns, sortedKeys, activeCount, searchQuery, statusFilter, setFilters, resetFilters, keyIdTooltip, onExportCSV, onCopyKeyId, onCopyCurlSnippet, isZh }) {
  const {
    keys = [], handleOpenCreateKey, selectedKeyIds = [], setSelectedKeyIds, handleBatchStatusKeys,
    handleBatchDeleteKeys, copiedKey, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey,
    handleUpdateKeyGroup, adminUser, pricingGroups = [], groupMultipliers = {}, onNavigateToPricing,
    onNavigateToDashboard, lang = 'zh',
  } = viewProps;
  const isAdmin = adminUser?.role === 'admin';
  const userGuaranteedGroup =
    adminUser?.group_name && adminUser.group_name !== 'default' ? adminUser.group_name : null;
  const allVisibleSelected =
    sortedKeys.length > 0 && sortedKeys.every((k) => selectedKeyIds.includes(k.id));

  return (
    <div className="space-y-6">
      <KeysToolbar
        totalCount={keys.length} activeCount={activeCount} searchQuery={searchQuery} statusFilter={statusFilter}
        setFilters={setFilters} controls={controls} onNavigateToPricing={onNavigateToPricing}
        onExportCSV={onExportCSV} onOpenCreateKey={handleOpenCreateKey} lang={lang}
      />
      {keys.length === 0 ? (
        <KeysEmptyState onOpenCreateKey={handleOpenCreateKey} isZh={isZh} />
      ) : (
        <div className="space-y-4">
          <KeysBatchBar
            selectedCount={selectedKeyIds.length} onBatchStatus={handleBatchStatusKeys}
            onBatchDelete={handleBatchDeleteKeys} onClearSelection={() => setSelectedKeyIds([])} isZh={isZh}
          />
          <KeysTable
            columns={columns} sortedKeys={sortedKeys} selectedKeyIds={selectedKeyIds}
            setSelectedKeyIds={setSelectedKeyIds} allVisibleSelected={allVisibleSelected}
            sort={controls.sort} toggleSort={controls.toggleSort} isVisible={controls.isVisible}
            resetFilters={resetFilters} keyIdTooltip={keyIdTooltip} copiedKey={copiedKey}
            onCopyKeyId={onCopyKeyId} canUserSwitch={isAdmin || !!userGuaranteedGroup} isAdmin={isAdmin}
            userGuaranteedGroup={userGuaranteedGroup} pricingGroups={pricingGroups}
            groupMultipliers={groupMultipliers} handleUpdateKeyGroup={handleUpdateKeyGroup}
            onNavigateToDashboard={onNavigateToDashboard} copyCurlSnippet={onCopyCurlSnippet}
            handleToggleKeyStatus={handleToggleKeyStatus} setActiveQuickKey={setActiveQuickKey}
            handleDeleteKey={handleDeleteKey} isZh={isZh}
          />
        </div>
      )}
    </div>
  );
}
