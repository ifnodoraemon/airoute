import { CheckCircle2, X } from 'lucide-react';
import { attentionScopeLabel } from '../lib/dashboardAttentionSummary';

function AttentionAllClear({ attention, channelsCount, isZh }) {
  const detail = attention.recentTotal > 0
    ? (isZh
      ? `${channelsCount} 个渠道断路器均未触发，${attentionScopeLabel(attention.scope, attention.timeframe, isZh)}无失败请求`
      : `${channelsCount} channel(s), no breaker tripped, no failed requests in ${attentionScopeLabel(attention.scope, attention.timeframe, isZh)}`)
    : (isZh
      ? `${channelsCount} 个渠道已配置，断路器均未触发；暂无请求日志`
      : `${channelsCount} channel(s) configured, no breaker tripped; no request logs yet`);
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200/70 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2.5">
      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
      <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-100 shrink-0">
        {isZh ? '运行正常' : 'All clear'}
      </span>
      <span className="ui-meta truncate">{detail}</span>
    </div>
  );
}

function AttentionItemCard({ handleDismissAttention, isZh, item, tone }) {
  const ItemIcon = item.icon;
  return (
    <div className={`rounded-xl border border-l-2 px-3.5 py-3 flex flex-col relative group ${tone.card}`}>
      <button
        onClick={(e) => {
          e.stopPropagation();
          handleDismissAttention(item.key);
        }}
        className="absolute top-2 right-2 p-1 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-md transition opacity-70 group-hover:opacity-100 cursor-pointer"
        title={isZh ? '忽略此项关注' : 'Dismiss notice'}
      >
        <X className="w-3.5 h-3.5" />
      </button>
      <div className="flex items-start gap-2 pr-5">
        <ItemIcon className={`w-4 h-4 shrink-0 mt-0.5 ${tone.icon}`} />
        <span className={`text-xs font-semibold leading-5 ${tone.title}`}>{item.title}</span>
      </div>
      <p className="ui-meta mt-1 flex-1">{item.detail}</p>
      {item.actionLabel && (
        <button
          onClick={() => {
            handleDismissAttention(item.key);
            item.onAction?.();
          }}
          className="ui-btn-ghost ui-btn-sm -ml-2.5 mt-1 self-start text-brand-active"
        >
          {item.actionLabel} →
        </button>
      )}
    </div>
  );
}

export default function DashboardAttention({
  attention, attentionItems, attentionTones, channels, dismissedAttentions, handleDismissAttention, isZh,
}) {
  const visibleAttentionItems = attentionItems.filter(item => !dismissedAttentions.includes(item.key));
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between">
        <h3 className="ui-section-title">{isZh ? '需要关注' : 'Needs attention'}</h3>
      </div>
      {visibleAttentionItems.length === 0 ? (
        <AttentionAllClear attention={attention} channelsCount={channels.length} isZh={isZh} />
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {visibleAttentionItems.map(item => (
            <AttentionItemCard
              key={item.key}
              handleDismissAttention={handleDismissAttention}
              isZh={isZh}
              item={item}
              tone={attentionTones[item.tone]}
            />
          ))}
        </div>
      )}
    </section>
  );
}
