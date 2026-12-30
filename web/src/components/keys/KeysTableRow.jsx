import RotateKey from './RotateKey';
import { Copy, Check, Sparkles, Terminal, Activity, Trash2 } from 'lucide-react';
import { keyDisplayRef } from '../../lib/apiKey';
import { COLUMN_CLASS, getGroupBadge, getGroupOptions } from './keyGroupHelpers';

function KeyRowPrimaryActions({ keyItem, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet }) {
  const telemetryTitle = isAdmin
    ? (isZh ? '查看该密钥的 RPM / TPM 指标' : 'View RPM/TPM metrics')
    : (isZh ? '查看该密钥的调用记录与扣费' : 'View this key’s usage and charges');
  return (
    <>
      <button
        type="button"
        onClick={() => onNavigateToDashboard && onNavigateToDashboard(keyItem.id)}
        className="ui-icon-btn border border-light bg-surface"
        title={telemetryTitle}
        aria-label={telemetryTitle}
      >
        <Activity className="w-3.5 h-3.5 text-brand-active" />
      </button>
      <button
        type="button"
        onClick={() => copyCurlSnippet(keyItem)}
        className="ui-icon-btn border border-light bg-surface"
        title={isZh ? '复制 cURL 快速接入命令' : 'Copy cURL command'}
        aria-label={isZh ? '复制 cURL 快速接入命令' : 'Copy cURL command'}
      >
        <Terminal className="w-3.5 h-3.5 text-secondary" />
      </button>
    </>
  );
}

function KeyRowActions({ keyItem, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey }) {
  const isDisabled = keyItem.status === 'disabled';
  const toggleClass = isDisabled
    ? 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border-emerald-500/30'
    : 'bg-surface text-primary hover:bg-subtle border-light';
  return (
    <td className="ui-td text-right whitespace-nowrap">
      <div className="flex items-center justify-end gap-1">
        {!isDisabled && <RotateKey id={keyItem.id} isZh={isZh} compact />}
        <KeyRowPrimaryActions {...{ keyItem, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet }} />
        <button
          type="button"
          onClick={() => handleToggleKeyStatus(keyItem)}
          className={`text-xs px-2.5 py-1 rounded-lg border font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${toggleClass}`}
          title={isDisabled ? (isZh ? '恢复启用' : 'Enable') : isZh ? '暂停使用' : 'Disable'}
        >
          {isDisabled ? (isZh ? '启用' : 'Enable') : isZh ? '停用' : 'Disable'}
        </button>
        <button
          type="button"
          onClick={() => setActiveQuickKey(keyItem)}
          className="ui-icon-btn border border-brand/30 bg-brand-selected text-brand-active hover:bg-brand/15"
          title={isZh ? '打开快速接入指引' : 'Open quick connect guide'}
          aria-label={isZh ? '打开快速接入指引' : 'Open quick connect guide'}
        >
          <Sparkles className="w-3.5 h-3.5 text-brand-active" />
        </button>
        <button
          type="button"
          onClick={() => handleDeleteKey(keyItem.id)}
          className="ui-icon-btn hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          title={isZh ? '删除密钥' : 'Delete key'}
          aria-label={isZh ? '删除密钥' : 'Delete key'}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </td>
  );
}

function KeyTokenCell({ keyItem: k, keyId, keyIdTooltip, copiedKey, onCopyKeyId, isZh }) {
  return (
    <td className={`ui-td font-mono text-brand-active ${COLUMN_CLASS.token}`}>
      <div className="flex items-center space-x-1 max-w-[150px]">
        <span className="select-all truncate" title={`${keyId}\n${keyIdTooltip}`}>{keyId}</span>
        {k.format_validation && (
          <span
            className="px-1.5 py-0.5 rounded text-[10px] font-sans bg-subtle text-secondary border border-light shrink-0"
            title={isZh ? '该密钥的请求格式校验级别' : 'Format validation level for this key'}
          >
            {k.format_validation}
          </span>
        )}
        <button
          type="button"
          onClick={() => onCopyKeyId(keyId)}
          className="p-1 hover:bg-brand-selected rounded-md text-secondary hover:text-brand-active transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 shrink-0"
          title={keyIdTooltip}
        >
          {copiedKey === keyId ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </div>
    </td>
  );
}

function KeyGroupCell({ keyItem: k, canUserSwitch, groupOptions, badge, handleUpdateKeyGroup, isZh }) {
  return (
    <td className={`ui-td ${COLUMN_CLASS.group}`}>
      {canUserSwitch ? (
        <select
          value={k.group_name || 'default'}
          onChange={(e) => handleUpdateKeyGroup && handleUpdateKeyGroup(k.id, e.target.value)}
          className="ui-field ui-field-sm w-auto max-w-[140px] cursor-pointer font-medium"
          title={isZh ? '切换该密钥的扣费分组' : 'Change billing group'}
        >
          {groupOptions.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
        </select>
      ) : (
        <span className={`inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-md text-xs font-medium border ${badge.className}`}>
          {badge.label}
        </span>
      )}
    </td>
  );
}

function KeyStatusCell({ status, isZh }) {
  const isDisabled = status === 'disabled';
  return (
    <td className="ui-td">
      {isDisabled ? (
        <span className="inline-flex items-center space-x-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
          <span>{isZh ? '已停用' : 'Disabled'}</span>
        </span>
      ) : (
        <span className="inline-flex items-center space-x-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium whitespace-nowrap">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
          <span>{isZh ? '正常' : 'Active'}</span>
        </span>
      )}
    </td>
  );
}

export default function KeysTableRow({
  keyItem: k, isSelected, onToggleSelect, isVisible, keyIdTooltip, copiedKey, onCopyKeyId,
  canUserSwitch, isAdmin, userGuaranteedGroup, pricingGroups, groupMultipliers, handleUpdateKeyGroup,
  onNavigateToDashboard, copyCurlSnippet, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey, isZh,
}) {
  const keyId = keyDisplayRef(k);
  const badge = getGroupBadge(k.group_name, groupMultipliers, isZh);
  const groupOptions = canUserSwitch
    ? getGroupOptions(k.group_name, { isAdmin, pricingGroups, groupMultipliers, userGuaranteedGroup, isZh })
    : [];
  return (
    <tr className="hover:bg-subtle/60 transition-colors duration-150">
      <td className="ui-td text-center">
        <input
          type="checkbox"
          className="rounded border-light text-brand focus:ring-brand cursor-pointer"
          checked={isSelected}
          onChange={(e) => { e.stopPropagation(); onToggleSelect(k.id, e.target.checked); }}
        />
      </td>
      {isVisible('name') && <td className="ui-td font-medium text-primary whitespace-nowrap">{k.tenant_id}</td>}
      {isVisible('token') && <KeyTokenCell keyItem={k} keyId={keyId} keyIdTooltip={keyIdTooltip} copiedKey={copiedKey} onCopyKeyId={onCopyKeyId} isZh={isZh} />}
      {isVisible('group') && <KeyGroupCell keyItem={k} canUserSwitch={canUserSwitch} groupOptions={groupOptions} badge={badge} handleUpdateKeyGroup={handleUpdateKeyGroup} isZh={isZh} />}
      {isVisible('usage') && <td className={`ui-td font-mono tabular-nums whitespace-nowrap ${COLUMN_CLASS.usage}`}><span className="text-primary font-semibold">¥{Number(k.used_cost || 0).toFixed(4)}</span></td>}
      {isVisible('budget') && (
        <td className={`ui-td font-mono tabular-nums whitespace-nowrap ${COLUMN_CLASS.budget}`}>
          <span className={k.budget > 0 ? 'text-brand-active font-medium' : 'text-secondary'}>
            {k.budget > 0 ? `¥${Number(k.budget).toFixed(2)}` : isZh ? '不限' : 'Unlimited'}
          </span>
        </td>
      )}
      {isVisible('models') && (
        <td className={`ui-td font-medium text-secondary ${COLUMN_CLASS.models}`}>
          {!k.allowed_models || k.allowed_models.length === 0 ? (
            <span className="inline-flex items-center whitespace-nowrap px-2 py-0.5 rounded-full text-xs bg-subtle text-secondary font-medium">{isZh ? '全部允许' : 'All Allowed'}</span>
          ) : (
            <span className="font-mono text-xs bg-subtle px-2 py-0.5 rounded border border-light text-primary">{k.allowed_models.join(', ')}</span>
          )}
        </td>
      )}
      {isVisible('rpm') && <td className={`ui-td font-mono tabular-nums whitespace-nowrap ${COLUMN_CLASS.rpm}`}>{k.rpm ? `${k.rpm} RPM` : isZh ? '不限' : 'Unlimited'}</td>}
      {isVisible('status') && <KeyStatusCell status={k.status} isZh={isZh} />}
      <KeyRowActions {...{ keyItem: k, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey }} />
    </tr>
  );
}
