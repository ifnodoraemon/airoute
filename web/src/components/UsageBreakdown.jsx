export default function UsageBreakdown({ report, isZh }) {
  const { requests, tokens, cost } = report;
  const format = value => Number(value || 0).toLocaleString(isZh ? 'zh-CN' : 'en-US');
  const amount = value => '¥' + Number(value || 0).toFixed(9);
  const missing = isZh ? '未上报' : 'Unreported';
  const metrics = [
    [isZh ? '输入' : 'Input', format(tokens.input)],
    [isZh ? '输出' : 'Output', format(tokens.output)],
    [isZh ? '缓存读取' : 'Cache reads', format(tokens.cache_read)],
    [isZh ? '缓存写入' : 'Cache writes', tokens.cache_write_samples ? format(tokens.cache_write) : missing],
    [isZh ? '思考' : 'Reasoning', tokens.reasoning_samples ? format(tokens.reasoning) : missing],
    [isZh ? '估算请求数' : 'Estimated requests', format(requests.estimated)],
  ];
  const charges = [
    [isZh ? '普通输入' : 'Uncached input', cost.input],
    [isZh ? '输出费' : 'Output cost', cost.output],
    [isZh ? '缓存读取费' : 'Cache read cost', cost.cache_read],
    [isZh ? '缓存写入费' : 'Cache write cost', cost.cache_write],
    [isZh ? '固定费用' : 'Fixed charges', cost.fixed],
    [isZh ? '未拆分费用' : 'Unallocated', cost.unallocated],
  ];
  return (
    <section className="ui-card p-4 space-y-3">
      <h3 className="ui-section-title">{isZh ? '用量明细' : 'Usage details'}</h3>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt className="ui-meta">{label}</dt>
            <dd className="font-mono tabular-nums text-sm text-primary">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="ui-meta">{isZh
        ? '缓存计入输入，思考计入输出。明细仅汇总已记录的数据。'
        : 'Input includes cache tokens. Output includes reasoning. Breakdowns cover recorded values only.'}</p>
      <details className="border-t border-light pt-2">
        <summary className="cursor-pointer text-sm text-secondary py-2">{isZh ? '费用明细' : 'Charge details'}</summary>
        <dl className="divide-y divide-light">
          {charges.map(([label, value]) => (
            <div key={label} className="flex justify-between gap-2 py-2 text-sm">
              <dt className="text-secondary">{label}</dt>
              <dd className="font-mono tabular-nums text-primary">{amount(value)}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}
