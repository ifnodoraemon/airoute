import RotateKey from './RotateKey';
import { Copy, Check, Sparkles, Terminal, Activity } from 'lucide-react';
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
        className="text-xs px-2.5 py-1 rounded-lg bg-brand-selected hover:bg-brand/15 text-brand-active border border-brand/30 font-medium transition-colors inline-flex items-center space-x-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={telemetryTitle}
      >
        <Activity className="w-3 h-3 text-brand-active" />
        <span className="hidden lg:inline">{isAdmin ? (isZh ? '遥测' : 'Telemetry') : isZh ? '用量' : 'Usage'}</span>
      </button>
      <button
        type="button"
        onClick={() => copyCurlSnippet(keyItem)}
        className="text-xs px-2.5 py-1 rounded-lg bg-subtle hover:bg-light/70 text-primary font-medium transition-colors inline-flex items-center space-x-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isZh ? '复制 cURL 快速接入命令' : 'Copy cURL command'}
      >
        <Terminal className="w-3 h-3 text-secondary" />
        <span className="hidden sm:inline">cURL</span>
      </button>
    </>
  );
}

function KeyRowActions({ keyItem, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey }) {
  const isDisabled = keyItem.status === 'disabled';
  const toggleClass = isDisabled
    ? 'bg-emerald-500/10 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/20 border-emerald-500/30'
    : 'bg-subtle text-primary hover:bg-light/70 border-light';
  return (
    <td className="ui-td text-right whitespace-nowrap space-x-1.5">
      {!isDisabled && <RotateKey id={keyItem.id} isZh={isZh} />}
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
        className="text-xs px-2.5 py-1 rounded-lg bg-brand-selected text-brand-active hover:bg-brand/15 border border-brand/30 font-medium transition-colors inline-flex items-center space-x-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isZh ? '打开快速接入指引' : 'Open quick connect guide'}
      >
        <Sparkles className="w-3 h-3 text-brand-active" />
        <span className="hidden md:inline">{isZh ? '快速接入' : 'Quick Connect'}</span>
      </button>
      <button
        type="button"
        onClick={() => handleDeleteKey(keyItem.id)}
        className="text-xs px-2 py-1 text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 transition-colors font-medium cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500/35"
      >
        {isZh ? '删除' : 'Delete'}
      </button>
    </td>
  );
}

function KeyTokenCell({ keyItem: k, keyId, keyIdTooltip, copiedKey, onCopyKeyId, isZh }) {
  return (
    <td className={`ui-td font-mono text-brand-active ${COLUMN_CLASS.token}`}>
      <div className="flex items-center space-x-1.5">
        <span className="select-all" title={keyIdTooltip}>{keyId}</span>
        {k.format_validation && (
          <span
            className="px-1.5 py-0.5 rounded text-[10px] font-sans bg-subtle text-secondary border border-light"
            title={isZh ? '该密钥的请求格式校验级别' : 'Format validation level for this key'}
          >
            {k.format_validation}
          </span>
        )}
        <button
          type="button"
          onClick={() => onCopyKeyId(keyId)}
          className="p-1 hover:bg-brand-selected rounded-md text-secondary hover:text-brand-active transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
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
          className="ui-field ui-field-sm w-auto cursor-pointer font-medium"
          title={isZh ? '切换该密钥的扣费分组' : 'Change billing group'}
        >
          {groupOptions.map((opt) => <option key={opt.id} value={opt.id}>{opt.label}</option>)}
        </select>
      ) : (
        <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${badge.className}`}>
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
        <span className="inline-flex items-center space-x-1.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500"></span>
          <span>{isZh ? '已停用' : 'Disabled'}</span>
        </span>
      ) : (
        <span className="inline-flex items-center space-x-1.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">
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
      {isVisible('name') && <td className="ui-td font-medium text-primary">{k.tenant_id}</td>}
      {isVisible('token') && <KeyTokenCell keyItem={k} keyId={keyId} keyIdTooltip={keyIdTooltip} copiedKey={copiedKey} onCopyKeyId={onCopyKeyId} isZh={isZh} />}
      {isVisible('group') && <KeyGroupCell keyItem={k} canUserSwitch={canUserSwitch} groupOptions={groupOptions} badge={badge} handleUpdateKeyGroup={handleUpdateKeyGroup} isZh={isZh} />}
      {isVisible('usage') && <td className={`ui-td font-mono tabular-nums ${COLUMN_CLASS.usage}`}><span className="text-primary font-semibold">¥{Number(k.used_cost || 0).toFixed(4)}</span></td>}
      {isVisible('budget') && (
        <td className={`ui-td font-mono tabular-nums ${COLUMN_CLASS.budget}`}>
          <span className={k.budget > 0 ? 'text-brand-active font-medium' : 'text-secondary'}>
            {k.budget > 0 ? `¥${Number(k.budget).toFixed(2)}` : isZh ? '不限' : 'Unlimited'}
          </span>
        </td>
      )}
      {isVisible('models') && (
        <td className={`ui-td font-medium text-secondary ${COLUMN_CLASS.models}`}>
          {!k.allowed_models || k.allowed_models.length === 0 ? (
            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs bg-subtle text-secondary font-medium">{isZh ? '全部允许' : 'All Allowed'}</span>
          ) : (
            <span className="font-mono text-xs bg-subtle px-2 py-0.5 rounded border border-light text-primary">{k.allowed_models.join(', ')}</span>
          )}
        </td>
      )}
      {isVisible('rpm') && <td className={`ui-td font-mono tabular-nums ${COLUMN_CLASS.rpm}`}>{k.rpm ? `${k.rpm} RPM` : isZh ? '不限' : 'Unlimited'}</td>}
      {isVisible('status') && <KeyStatusCell status={k.status} isZh={isZh} />}
      <KeyRowActions {...{ keyItem: k, isAdmin, isZh, onNavigateToDashboard, copyCurlSnippet, handleToggleKeyStatus, setActiveQuickKey, handleDeleteKey }} />
    </tr>
  );
}
