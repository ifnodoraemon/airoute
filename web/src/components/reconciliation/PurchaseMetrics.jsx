const statuses = {
  missing_snapshot: ['缺历史快照', 'Missing snapshot'],
  missing: ['缺失报价', 'Missing quote'],
  disabled: ['报价停用', 'Disabled quote'],
  missing_cache_read: ['缺缓存读取价', 'Missing cache read rate'],
  missing_cache_write: ['缺缓存写入价', 'Missing cache write rate'],
  invalid_usage: ['缓存用量异常', 'Invalid cache usage'],
};

function amount(value) {
  return value.toLocaleString('en-US', { maximumFractionDigits: 9 });
}

export default function PurchaseMetrics({ data, isZh }) {
  if (data.estimated_requests == null) return null;
  const costs = data.estimated_cost == null ? data.estimated_costs : {
    [data.purchase_currency]: data.estimated_cost,
  };
  const warning = statuses[data.quote_status]?.[isZh ? 0 : 1];
  return (
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-secondary font-mono tabular-nums">
      {data.upstream_model && <span>{isZh ? '上游' : 'Upstream'} {data.upstream_model}</span>}
      {Object.entries(costs || {}).map(([currency, cost]) => (
        <span key={currency}>{isZh ? '估算采购' : 'Est. cost'} {currency} {amount(cost)}</span>
      ))}
      {data.comparable_revenue != null && data.estimated_profit != null && (
        <span>{isZh ? '可比收入' : 'Matched revenue'} CNY {amount(data.comparable_revenue)}</span>
      )}
      {data.estimated_profit != null && (
        <span className="font-semibold text-primary">
          {isZh ? '估算毛利' : 'Est. profit'} CNY {amount(data.estimated_profit)}
          {data.margin_percent != null && ` (${data.margin_percent}%)`}
        </span>
      )}
      {data.quote_status === 'priced' && data.estimated_profit == null && (
        <span>{isZh ? '跨币种，毛利不可比' : 'Currency mismatch'}</span>
      )}
      {(warning || data.missing_quotes > 0) && (
        <span className="text-amber-700 dark:text-amber-400">
          {warning || (isZh ? '缺报价或用量异常' : 'Unpriced models')} {data.missing_quotes ?? data.purchase_currency}
        </span>
      )}
      {data.missing_snapshot_requests > 0 && (
        <span className="text-amber-700 dark:text-amber-400">
          {isZh ? '缺历史快照请求' : 'Calls without snapshots'} {data.missing_snapshot_requests}
        </span>
      )}
      {data.estimated_requests > 0 && <span>{isZh ? '估算用量请求' : 'Estimated usage calls'} {data.estimated_requests}</span>}
    </div>
  );
}

export function PurchaseCell({ data, isZh }) {
  return (
    <>
      CNY {amount(data.total_cost || 0)}
      <div className="mt-1 max-w-64 ml-auto whitespace-normal break-words font-normal">
        <PurchaseMetrics data={data} isZh={isZh} />
      </div>
    </>
  );
}
