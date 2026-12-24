import { PurchaseCell } from './PurchaseMetrics';
import { Fragment } from 'react';
import { Server, ChevronDown, ChevronUp, ExternalLink } from 'lucide-react';
import { getUncachedPromptTokens } from '../../hooks/useSupplierReconciliation';
import ReconciliationModelBreakdown from './ReconciliationModelBreakdown';

function ChannelStatusBadge({ status, isZh }) {
  if (status === 'active') {
    return (
      <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium flex items-center space-x-1 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
        <span>{isZh ? '在用' : 'Active'}</span>
      </span>
    );
  }
  if (status === 'disabled') {
    return (
      <span className="text-xs text-secondary font-medium flex items-center space-x-1 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-secondary inline-block" />
        <span>{isZh ? '停用' : 'Disabled'}</span>
      </span>
    );
  }
  if (status === 'deleted') {
    return (
      <span className="text-xs text-amber-500 dark:text-amber-400 font-medium flex items-center space-x-1 whitespace-nowrap">
        <span className="w-1.5 h-1.5 rounded-full bg-amber-500 inline-block" />
        <span>{isZh ? '已下架' : 'Deleted'}</span>
      </span>
    );
  }
  return null;
}

function getSuccessRateClass(rate) {
  if (rate >= 99) return 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300';
  if (rate >= 95) return 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300';
  return 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300';
}

function SupplierIdentityCell({ supplier, isZh }) {
  return (
    <td className="ui-td">
      <div className="flex items-center space-x-2.5">
        <div className="w-8 h-8 rounded-lg bg-subtle border border-light flex items-center justify-center shrink-0 shadow-2xs">
          <Server className="w-4 h-4 text-brand-active" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center space-x-2 font-medium text-primary">
            <span className="font-semibold text-sm">
              {supplier.channel_name || (isZh ? '未命名渠道' : 'Unnamed Channel')}
            </span>
            <span className="text-xs px-1.5 py-0.5 rounded bg-subtle text-secondary font-mono font-medium border border-light/60">
              {supplier.channel_type || 'openai'}
            </span>
            <ChannelStatusBadge status={supplier.channel_status} isZh={isZh} />
          </div>
          <div className="ui-meta font-mono truncate max-w-xs mt-0.5" title={supplier.base_url}>
            {supplier.base_url || (isZh ? '默认网关转发' : 'Default gateway')}
          </div>
        </div>
      </div>
    </td>
  );
}

function SupplierCallsCell({ supplier, hasUsage, isZh }) {
  return (
    <td className="ui-td text-right font-mono tabular-nums whitespace-nowrap">
      <div className="font-semibold text-primary">
        {(supplier.total_requests || 0).toLocaleString()}
      </div>
      {hasUsage ? (
        <div className="flex items-center justify-end space-x-1 mt-0.5">
          <span className={`inline-block text-xs px-1.5 py-0.2 rounded font-medium whitespace-nowrap ${getSuccessRateClass(supplier.success_rate)}`}>
            {supplier.success_rate}%
          </span>
          {supplier.failed_requests > 0 && (
            <span className="text-xs text-rose-500 dark:text-rose-400">
              ({supplier.failed_requests} {isZh ? '败' : 'err'})
            </span>
          )}
        </div>
      ) : (
        <span className="inline-block text-xs px-1.5 py-0.2 rounded font-medium mt-0.5 bg-subtle text-secondary">
          {isZh ? '期内无调用' : 'No Traffic'}
        </span>
      )}
    </td>
  );
}

function SupplierActionsCell({ supplier, isExpanded, onToggleExpand, onNavigateToLogs, isZh }) {
  return (
    <td className="ui-td text-center space-x-1.5 whitespace-nowrap">
      {supplier.models && supplier.models.length > 0 && (
        <button
          type="button"
          onClick={() => onToggleExpand(supplier.channel_name)}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '查看该供应商各模型消耗细项' : 'View model breakdown'}
        >
          <span>{supplier.models.length} {isZh ? '个模型' : 'models'}</span>
          {isExpanded
            ? <ChevronUp className="w-3 h-3 text-secondary" />
            : <ChevronDown className="w-3 h-3 text-secondary" />}
        </button>
      )}
      {onNavigateToLogs && (
        <button
          type="button"
          onClick={() => onNavigateToLogs(supplier.channel_name)}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '在审计日志中查看该供应商全部流水与厂商单号 (chat_id)' : 'Audit logs & chat_id'}
        >
          <span>{isZh ? '核对流水' : 'Logs'}</span>
          <ExternalLink className="w-2.5 h-2.5" />
        </button>
      )}
    </td>
  );
}

function SupplierRow({ supplier, isExpanded, onToggleExpand, onNavigateToLogs, isZh }) {
  const hasUsage = (supplier.total_requests || 0) > 0;
  const uncachedPrompt = getUncachedPromptTokens(supplier);
  const cachedTokens = supplier.cached_tokens || 0;

  return (
    <tr className="ui-tr-hover">
      <SupplierIdentityCell supplier={supplier} isZh={isZh} />
      <SupplierCallsCell supplier={supplier} hasUsage={hasUsage} isZh={isZh} />
      <td className="ui-td text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap">
        {uncachedPrompt.toLocaleString()}
      </td>
      <td className="ui-td text-right font-mono tabular-nums text-primary font-medium whitespace-nowrap">
        {(supplier.completion_tokens || 0).toLocaleString()}
      </td>
      <td className="ui-td text-right font-mono tabular-nums whitespace-nowrap">
        {cachedTokens > 0 ? (
          <span className="text-amber-600 dark:text-amber-400 font-medium">{cachedTokens.toLocaleString()}</span>
        ) : (
          <span className="text-secondary">-</span>
        )}
      </td>
      <td className="ui-td text-right font-mono tabular-nums whitespace-nowrap">
        {hasUsage && supplier.avg_tps > 0 ? (
          <div className="flex items-center justify-end space-x-1 font-semibold">
            <span className="text-brand-active">{supplier.avg_tps}</span>
            <span className="text-xs text-secondary font-normal">tok/s</span>
          </div>
        ) : (
          <span className="text-secondary">-</span>
        )}
      </td>
      <td className="ui-td text-right font-mono tabular-nums whitespace-nowrap">
        <div className="font-bold text-sm text-primary">
          <PurchaseCell data={supplier} isZh={isZh} />
        </div>
      </td>
      <td className="ui-td text-right font-mono tabular-nums text-xs text-secondary whitespace-nowrap">
        <div className="font-medium text-primary">{supplier.avg_duration_ms || 0} ms</div>
        <div className="text-xs text-secondary">TTFT: {supplier.avg_ttft_ms || 0} ms</div>
      </td>
      <SupplierActionsCell
        supplier={supplier}
        isExpanded={isExpanded}
        onToggleExpand={onToggleExpand}
        onNavigateToLogs={onNavigateToLogs}
        isZh={isZh}
      />
    </tr>
  );
}

const STICKY_TH = 'ui-th sticky top-0 z-20 bg-subtle/90 border-b border-light';

function ReconciliationTableHead({ isZh }) {
  return (
    <thead className="sticky top-0 z-20 shadow-2xs">
      <tr className="text-secondary text-[11px] font-medium">
        <th className={`${STICKY_TH} min-w-[160px]`}>{isZh ? '供应商' : 'Supplier'}</th>
        <th className={`${STICKY_TH} text-right w-20 min-w-[75px]`}>{isZh ? '调用量' : 'Calls'}</th>
        <th className={`${STICKY_TH} text-right w-20 min-w-[70px]`} title={isZh ? '未缓存输入 Prompt Token' : 'Uncached prompt tokens'}>{isZh ? '输入' : 'Input'}</th>
        <th className={`${STICKY_TH} text-right w-20 min-w-[70px]`} title={isZh ? '模型输出 Completion Token' : 'Completion tokens'}>{isZh ? '输出' : 'Output'}</th>
        <th className={`${STICKY_TH} text-right w-18 min-w-[65px]`} title={isZh ? '前缀缓存命中 Token' : 'Cached prefix tokens'}>{isZh ? '缓存' : 'Cached'}</th>
        <th className={`${STICKY_TH} text-right w-20 min-w-[70px]`} title={isZh ? '生成速率 (Tokens/秒)' : 'Tokens per second'}>TPS</th>
        <th className={`${STICKY_TH} text-right w-20 min-w-[75px]`}>{isZh ? '客户计费' : 'Charges'}</th>
        <th className={`${STICKY_TH} text-right w-24 min-w-[85px]`}>{isZh ? '耗时 / TTFT' : 'Latency / TTFT'}</th>
        <th className={`${STICKY_TH} text-center w-24 min-w-[85px]`}>{isZh ? '操作' : 'Actions'}</th>
      </tr>
    </thead>
  );
}

export default function ReconciliationTable({
  suppliers,
  expandedSuppliers,
  onToggleExpand,
  onNavigateToLogs,
  isZh,
}) {
  if (suppliers.length === 0) {
    return (
      <div className="ui-card overflow-hidden">
        <div className="p-12 text-center flex flex-col items-center justify-center space-y-2">
          <Server className="w-10 h-10 text-secondary/40" />
          <h4 className="font-medium text-xs text-primary">
            {isZh ? '所选时间范围内暂无对账流水记录' : 'No reconciliation records for selected period'}
          </h4>
          <p className="ui-meta">
            {isZh ? '发起模型调用后，各服务商将自动沉淀对账流水' : 'Invocations through gateway will automatically log here'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="ui-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[900px]">
          <ReconciliationTableHead isZh={isZh} />
          <tbody className="divide-y divide-light/60">
            {suppliers.map((supplier) => {
              const isExpanded = !!expandedSuppliers[supplier.channel_name];
              return (
                <Fragment key={supplier.channel_name || supplier.channel_id}>
                  <SupplierRow
                    supplier={supplier}
                    isExpanded={isExpanded}
                    onToggleExpand={onToggleExpand}
                    onNavigateToLogs={onNavigateToLogs}
                    isZh={isZh}
                  />
                  {isExpanded && supplier.models && supplier.models.length > 0 && (
                    <ReconciliationModelBreakdown supplier={supplier} isZh={isZh} />
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
