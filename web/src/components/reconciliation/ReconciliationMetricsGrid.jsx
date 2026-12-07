import { DollarSign, Activity, Layers, Cpu, Sparkles, Clock } from 'lucide-react';

function MetricCard({ label, icon, value, valueClass = 'text-primary', meta, metaClass = 'ui-meta mt-0.5 truncate' }) {
  return (
    <div className="ui-card p-3.5 shadow-xs">
      <div className="flex items-center justify-between text-secondary mb-1">
        <span className="text-xs font-medium">{label}</span>
        {icon}
      </div>
      <div className={`text-lg font-bold font-mono tabular-nums tracking-tight truncate ${valueClass}`}>
        {value}
      </div>
      <div className={metaClass}>{meta}</div>
    </div>
  );
}

export default function ReconciliationMetricsGrid({ summary, summaryUncachedPrompt, isZh }) {
  const cards = [
    {
      key: 'cost',
      label: isZh ? '按渠道汇总客户计费' : 'Customer Charges by Channel',
      icon: <DollarSign className="w-4 h-4 text-emerald-500" />,
      value: `¥${(summary.total_cost || 0).toFixed(4)}`,
      meta: isZh ? '按客户费率计算；不代表上游采购成本' : 'Customer rates; upstream purchase cost unavailable',
    },
    {
      key: 'requests',
      label: isZh ? '已对账调用量' : 'Invocations',
      icon: <Activity className="w-4 h-4 text-brand-active" />,
      value: (summary.total_requests || 0).toLocaleString(),
      meta: isZh ? `成功率 ${summary.success_rate || 100}%` : `Success ${summary.success_rate || 100}%`,
      metaClass: 'text-xs text-emerald-600 dark:text-emerald-400 mt-0.5 truncate font-medium tabular-nums',
    },
    {
      key: 'uncached',
      label: isZh ? '未缓存输入 Token' : 'Uncached Input',
      icon: <Layers className="w-4 h-4 text-brand-active" />,
      value: summaryUncachedPrompt.toLocaleString(),
      meta: isZh ? '纯输入结算基数' : 'Full price input',
    },
    {
      key: 'completion',
      label: isZh ? '输出补全 Token' : 'Completion',
      icon: <Cpu className="w-4 h-4 text-secondary" />,
      value: (summary.completion_tokens || 0).toLocaleString(),
      meta: isZh ? '模型输出解码量' : 'Generated tokens',
    },
    {
      key: 'cached',
      label: isZh ? '前缀缓存 Token' : 'Cached Tokens',
      icon: <Sparkles className="w-4 h-4 text-amber-500" />,
      value: (summary.cached_tokens || 0).toLocaleString(),
      valueClass: 'text-amber-600 dark:text-amber-400',
      meta: isZh ? '享上游缓存折扣' : 'Prefix cache hits',
    },
    {
      key: 'tps',
      label: isZh ? '生成速率 (TPS)' : 'Decoding Speed',
      icon: <Clock className="w-4 h-4 text-brand-active" />,
      value: summary.avg_tps ? `${summary.avg_tps} tok/s` : '-',
      valueClass: 'text-brand-active',
      meta: `TTFT: ${summary.avg_ttft_ms || 0} ms`,
      metaClass: 'ui-meta mt-0.5 truncate font-mono tabular-nums',
    },
  ];

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {cards.map(({ key, ...card }) => (
        <MetricCard key={key} {...card} />
      ))}
    </div>
  );
}
