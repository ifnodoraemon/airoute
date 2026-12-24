import { useMemo } from 'react';
import { toCSV } from '../config';
import useTableControls from '../hooks/useTableControls';
import useUrlFilters from '../hooks/useUrlFilters';
import { keyDisplayRef } from '../lib/apiKey';
import {
  buildKeysColumns, copyKeyCurlSnippet, filterKeysList, KeysViewContent,
} from './KeysViewSections';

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
        'ID', '密钥别名', '密钥 ID', '计费分组', '已用额度(元)', '预算上限(元)',
        '授权模型', '速率限制(RPM)', '状态', '创建时间',
      ]
    : [
        'ID', 'Alias', 'Key ID', 'Billing Group', 'Used Cost', 'Budget Cap',
        'Allowed Models', 'Rate Limit (RPM)', 'Status', 'Created At',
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

export default function KeysView(props) {
  const { keys = [], models = [], copyToClipboard, showToast, lang = 'zh' } = props;
  const isZh = lang === 'zh';
  const [filters, setFilters, resetFilters] = useUrlFilters('keys', { q: '', status: 'all' });
  const searchQuery = filters.q || '';
  const statusFilter = filters.status || 'all';
  const keyIdTooltip = isZh
    ? '密钥 ID（仅用于日志与工单识别，不能用于鉴权）'
    : 'Key ID (identifies a key in logs and tickets; cannot authenticate)';
  const columns = useMemo(() => buildKeysColumns(isZh, keyIdTooltip), [isZh, keyIdTooltip]);
  const controls = useTableControls({
    columns,
    storageKey: 'airoute.keys.columns',
    initialSort: { key: 'usage', dir: 'desc' },
  });
  const sortedKeys = controls.sortRows(filterKeysList(keys, statusFilter, searchQuery));
  const activeCount = keys.filter((k) => k.status !== 'disabled').length;
  const handleCopyKeyId = async (value) => {
    const copied = await copyToClipboard(value);
    if (copied === false) {
      showToast?.(
        isZh ? '复制密钥 ID 失败，请手动选中复制' : 'Could not copy the key ID — select it and copy manually',
        'error'
      );
    }
  };
  const onCopyCurlSnippet = (key) => copyKeyCurlSnippet({ key, models, copyToClipboard, showToast, isZh });

  return (
    <KeysViewContent
      viewProps={props}
      controls={controls}
      columns={columns}
      sortedKeys={sortedKeys}
      activeCount={activeCount}
      searchQuery={searchQuery}
      statusFilter={statusFilter}
      setFilters={setFilters}
      resetFilters={resetFilters}
      keyIdTooltip={keyIdTooltip}
      onExportCSV={() => downloadKeysCsv(sortedKeys, isZh, showToast)}
      onCopyKeyId={handleCopyKeyId}
      onCopyCurlSnippet={onCopyCurlSnippet}
      isZh={isZh}
    />
  );
}
