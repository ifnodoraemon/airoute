import { PurchaseCell } from './PurchaseMetrics';
import { Layers } from 'lucide-react';
import { getUncachedPromptTokens } from '../../hooks/useSupplierReconciliation';

export default function ReconciliationModelBreakdown({ supplier, isZh }) {
  return (
    <tr className="bg-subtle/40 border-b border-light">
      <td colSpan="9" className="py-3.5 px-6">
        <div className="text-xs font-semibold text-primary mb-2 flex items-center space-x-2">
          <Layers className="w-3.5 h-3.5 text-brand-active" />
          <span>
            {isZh
              ? `[${supplier.channel_name}] 模型级对账结算明细`
              : `[${supplier.channel_name}] Model Breakdown`}
          </span>
        </div>

        <div className="border border-light rounded-xl overflow-hidden bg-surface text-xs shadow-2xs">
          <table className="w-full text-left min-w-[850px]">
            <thead className="bg-subtle text-secondary text-[11px] border-b border-light font-semibold">
              <tr>
                <th className="ui-th min-w-[140px]">{isZh ? '模型' : 'Model'}</th>
                <th className="ui-th text-right w-20 min-w-[75px]">{isZh ? '调用量' : 'Calls'}</th>
                <th className="ui-th text-right w-20 min-w-[70px]" title={isZh ? '未缓存输入 Prompt Token' : 'Uncached prompt tokens'}>
                  {isZh ? '输入' : 'Input'}
                </th>
                <th className="ui-th text-right w-20 min-w-[70px]" title={isZh ? '模型输出 Completion Token' : 'Completion tokens'}>
                  {isZh ? '输出' : 'Output'}
                </th>
                <th className="ui-th text-right w-18 min-w-[65px]" title={isZh ? '前缀缓存命中 Token' : 'Cached prefix tokens'}>
                  {isZh ? '缓存' : 'Cached'}
                </th>
                <th className="ui-th text-right w-20 min-w-[70px]" title={isZh ? '生成速率 (Tokens/秒)' : 'Tokens per second'}>
                  TPS
                </th>
                <th className="ui-th text-right w-20 min-w-[75px]">{isZh ? '客户计费' : 'Charges'}</th>
                <th className="ui-th text-right w-24 min-w-[85px]">{isZh ? '耗时 / TTFT' : 'Latency / TTFT'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light/60 font-mono text-xs">
              {supplier.models.map((m) => {
                const uncached = getUncachedPromptTokens(m);
                const cached = m.cached_tokens || 0;
                const avgTps = m.avg_tps || 0;
                return (
                  <tr key={JSON.stringify([m.model, m.upstream_model, m.quote])} className="ui-tr-hover">
                    <td className="ui-td font-sans font-medium text-primary">{m.model}</td>
                    <td className="ui-td text-right tabular-nums whitespace-nowrap">
                      <span className="font-semibold text-primary">{m.total_requests ?? 0}</span>
                      <span className="text-xs text-secondary ml-1.5">
                        ({m.success_requests ?? 0}/{m.failed_requests ?? 0})
                      </span>
                    </td>
                    <td className="ui-td text-right text-primary tabular-nums whitespace-nowrap">
                      {uncached.toLocaleString()}
                    </td>
                    <td className="ui-td text-right text-primary tabular-nums whitespace-nowrap">
                      {(m.completion_tokens || 0).toLocaleString()}
                    </td>
                    <td className="ui-td text-right tabular-nums whitespace-nowrap">
                      {cached > 0 ? (
                        <span className="text-amber-600 dark:text-amber-400 font-medium">
                          {cached.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-secondary">-</span>
                      )}
                    </td>
                    <td className="ui-td text-right tabular-nums whitespace-nowrap">
                      {avgTps > 0 ? (
                        <span className="text-brand-active font-medium">
                          {avgTps} <span className="text-xs text-secondary font-normal">tok/s</span>
                        </span>
                      ) : (
                        <span className="text-secondary">-</span>
                      )}
                    </td>
                    <td className="ui-td text-right font-bold text-primary tabular-nums whitespace-nowrap">
                      <PurchaseCell data={m} isZh={isZh} />
                    </td>
                    <td className="ui-td text-right text-secondary text-xs tabular-nums whitespace-nowrap">
                      {m.avg_duration_ms || 0}ms / TTFT {m.avg_ttft_ms || 0}ms
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </td>
    </tr>
  );
}
