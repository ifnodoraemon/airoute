import { useMemo } from 'react';
import { getGatewayOrigin, toCSV } from '../config';
import useTableControls from '../hooks/useTableControls';
import useUrlFilters from '../hooks/useUrlFilters';
import { availableKeyModels } from '../lib/keyModels';
import { inferClientModality } from '../lib/modelModality';
import { keyDisplayRef } from '../lib/apiKey';
import KeysToolbar, { KeysBatchBar } from './keys/KeysToolbar';
import KeysTable, { KeysEmptyState } from './keys/KeysTable';

function buildKeysCsvRows(sortedKeys, isZh) {
  return sortedKeys.map((k) => [
    k.id,
    k.tenant_id || '',
    // Never export a credential: the key ID identifies the row, nothing more.
    keyDisplayRef(k),
    k.group_name || 'default',
    (k.used_cost || 0).toFixed(4),
    k.budget > 0 ? k.budget.toFixed(2) : isZh ? '不限' : 'Unlimited',
    (k.allowed_models || []).join(';') || '*',
    k.rpm || (isZh ? '不限' : 'Unlimited'),
    k.status === 'disabled' ? (isZh ? '已停用' : 'Disabled') : isZh ? '正常' : 'Active',
    k.created_at || '',
  ]);
}

function downloadKeysCsv(sortedKeys, isZh, showToast) {
  if (sortedKeys.length === 0) {
    showToast?.(isZh ? '当前没有可导出的密钥' : 'No keys available for export', 'warning');
    return;
  }
  const headers = isZh
    ? [
        'ID',
        '密钥别名',
        '密钥 ID',
        '计费分组',
        '已用额度(元)',
        '预算上限(元)',
        '授权模型',
        '速率限制(RPM)',
        '状态',
        '创建时间',
      ]
    : [
        'ID',
        'Alias',
        'Key ID',
        'Billing Group',
        'Used Cost',
        'Budget Cap',
        'Allowed Models',
        'Rate Limit (RPM)',
        'Status',
        'Created At',
      ];
  const csvContent = toCSV(headers, buildKeysCsvRows(sortedKeys, isZh));
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `airoute-api-keys-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  showToast?.(
    isZh ? `成功导出 ${sortedKeys.length} 个密钥数据` : `Successfully exported ${sortedKeys.length} keys`,
    'success'
  );
}

export default function KeysView({
  keys = [],
  models = [],
  handleOpenCreateKey,
  selectedKeyIds = [],
  setSelectedKeyIds,
  handleBatchStatusKeys,
  handleBatchDeleteKeys,
  copyToClipboard,
  copiedKey,
  handleToggleKeyStatus,
  setActiveQuickKey,
  handleDeleteKey,
  handleUpdateKeyGroup,
  adminUser,
  pricingGroups = [],
  groupMultipliers = {},
  onNavigateToPricing,
  onNavigateToDashboard,
  showToast,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  // Filters live in the URL (keys.q / keys.status) so they survive module
  // switches and the current view can be shared as a link.
  const [filters, setFilters, resetFilters] = useUrlFilters('keys', { q: '', status: 'all' });
  const searchQuery = filters.q || '';
  const statusFilter = filters.status || 'all';

  // The list only carries a public key ID: it identifies the key in logs and
  // tickets, so it is safe to copy, but it can never authenticate a call.
  const keyIdTooltip = isZh
    ? '密钥 ID（仅用于日志与工单识别，不能用于鉴权）'
    : 'Key ID (identifies a key in logs and tickets; cannot authenticate)';

  const columns = useMemo(
    () => [
      { key: 'name', label: isZh ? '密钥别名' : 'Key Name', sortValue: (k) => k.tenant_id || '' },
      { key: 'token', label: isZh ? '密钥 ID' : 'Key ID', sortable: false, tooltip: keyIdTooltip },
      { key: 'group', label: isZh ? '计费分组' : 'Pricing Group', sortValue: (k) => (k.group_name || 'default').toLowerCase() },
      { key: 'usage', label: isZh ? '已用额度' : 'Spent', sortValue: (k) => Number(k.used_cost || 0) },
      { key: 'budget', label: isZh ? '预算上限' : 'Budget Cap', sortValue: (k) => (Number(k.budget) > 0 ? Number(k.budget) : Number.MAX_SAFE_INTEGER) },
      { key: 'models', label: isZh ? '授权模型范围' : 'Allowed Models', sortValue: (k) => (k.allowed_models || []).length },
      { key: 'rpm', label: isZh ? '速率限流' : 'Rate Limit', sortValue: (k) => (Number(k.rpm) > 0 ? Number(k.rpm) : Number.MAX_SAFE_INTEGER) },
      { key: 'status', label: isZh ? '状态' : 'Status', sortValue: (k) => (k.status === 'disabled' ? 1 : 0) },
    ],
    [isZh, keyIdTooltip]
  );

  const controls = useTableControls({
    columns,
    storageKey: 'airoute.keys.columns',
    initialSort: { key: 'usage', dir: 'desc' },
  });
  const { sort, toggleSort, sortRows, isVisible } = controls;

  const isAdmin = adminUser?.role === 'admin';
  const userGuaranteedGroup =
    adminUser?.group_name && adminUser.group_name !== 'default' ? adminUser.group_name : null;
  const canUserSwitch = isAdmin || !!userGuaranteedGroup;

  const filteredKeys = keys.filter((k) => {
    if (statusFilter !== 'all' && k.status !== statusFilter) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (k.tenant_id || '').toLowerCase().includes(q) ||
      (k.key_id || '').toLowerCase().includes(q) ||
      (k.group_name || '').toLowerCase().includes(q)
    );
  });

  const sortedKeys = sortRows(filteredKeys);
  const allVisibleSelected =
    sortedKeys.length > 0 && sortedKeys.every((k) => selectedKeyIds.includes(k.id));
  const activeCount = keys.filter((k) => k.status !== 'disabled').length;

  const handleCopyKeyId = async (value) => {
    const copied = await copyToClipboard(value);
    if (copied === false) {
      showToast?.(
        isZh
          ? '复制密钥 ID 失败，请手动选中复制'
          : 'Could not copy the key ID — select it and copy manually',
        'error'
      );
    }
  };

  const copyCurlSnippet = async (key) => {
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
    showToast?.(
      isZh ? 'cURL 调用示例已复制到剪贴板' : 'cURL example copied to clipboard',
      'success'
    );
  };

  return (
    <div className="space-y-6">
      <KeysToolbar
        totalCount={keys.length}
        activeCount={activeCount}
        searchQuery={searchQuery}
        statusFilter={statusFilter}
        setFilters={setFilters}
        controls={controls}
        onNavigateToPricing={onNavigateToPricing}
        onExportCSV={() => downloadKeysCsv(sortedKeys, isZh, showToast)}
        onOpenCreateKey={handleOpenCreateKey}
        lang={lang}
      />

      {keys.length === 0 ? (
        <KeysEmptyState onOpenCreateKey={handleOpenCreateKey} isZh={isZh} />
      ) : (
        <div className="space-y-4">
          <KeysBatchBar
            selectedCount={selectedKeyIds.length}
            onBatchStatus={handleBatchStatusKeys}
            onBatchDelete={handleBatchDeleteKeys}
            onClearSelection={() => setSelectedKeyIds([])}
            isZh={isZh}
          />
          <KeysTable
            columns={columns}
            sortedKeys={sortedKeys}
            selectedKeyIds={selectedKeyIds}
            setSelectedKeyIds={setSelectedKeyIds}
            allVisibleSelected={allVisibleSelected}
            sort={sort}
            toggleSort={toggleSort}
            isVisible={isVisible}
            resetFilters={resetFilters}
            keyIdTooltip={keyIdTooltip}
            copiedKey={copiedKey}
            onCopyKeyId={handleCopyKeyId}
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
        </div>
      )}
    </div>
  );
}
