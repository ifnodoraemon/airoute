import { Trash2 } from 'lucide-react';
import SupplierQuoteSummary from '../SupplierQuoteSummary';
import { compareQuote, quoteCurrency, quoteMoney } from '../../lib/supplierQuotes';

function getComparison(quote, model, prices, modelRoutes) {
  return compareQuote(
    quote,
    prices,
    model,
    modelRoutes.find((route) => route.model === model)
  );
}

function SpreadCell({ quote, model, prices, modelRoutes, isZh }) {
  const result = getComparison(quote, model, prices, modelRoutes);
  const reasons = {
    unpriced: isZh ? '未配置默认售价' : 'No default retail rate',
    missing: isZh ? '未报价' : 'Not quoted',
    disabled: isZh ? '报价已停用' : 'Quote disabled',
    currency: isZh ? '币种不同，不换算' : 'Different currencies; no conversion',
    basis: isZh ? '计费口径不同' : 'Different billing basis',
  };
  if (result.reason) return <span className="text-secondary">{reasons[result.reason]}</span>;
  return (result.fixed != null ? [result.fixed] : [result.input, result.output]).map(
    (value, index) => (
      <span
        key={index}
        className={`block font-mono tabular-nums ${value < 0 ? 'text-rose-600 dark:text-rose-400 font-semibold' : ''}`}
      >
        {quoteMoney(value, quoteCurrency(quote))}
      </span>
    )
  );
}

function RouteRetailBinding({ binding, quote, prices, modelRoutes, isZh }) {
  const retail = getComparison(quote, binding.model, prices, modelRoutes).retail;
  return (
    <div>
      <p className="font-mono">{binding.model}</p>
      {binding.retail_price_source === 'wildcard' && (
        <p className="text-secondary">
          {isZh ? '继承规则：' : 'Inherited rule: '}
          {binding.retail_price?.model}
        </p>
      )}
      {binding.retail_price_source === 'default' && (
        <p className="text-amber-700 dark:text-amber-400">
          {isZh ? '系统兜底价，尚未配置售价' : 'System fallback; retail rate unconfigured'}
        </p>
      )}
      {retail ? (
        <>
          <p className="text-secondary">
            {retail.currency || 'CNY'} ·{' '}
            {isZh ? '输入 / 输出，每百万 Token' : 'Input / output per 1M tokens'}
          </p>
          <p className="font-mono tabular-nums">
            {quoteMoney(retail.prompt_price, retail.currency)} /{' '}
            {quoteMoney(retail.completion_price, retail.currency)}
          </p>
          {Number(retail.fixed_price) > 0 && (
            <p className="font-mono tabular-nums">
              {isZh ? '另收固定价：' : 'Additional fixed rate: '}
              {quoteMoney(retail.fixed_price, retail.currency)}
            </p>
          )}
        </>
      ) : (
        <p className="text-secondary">
          {isZh ? '未配置默认售价' : 'No default retail rate'}
        </p>
      )}
    </div>
  );
}

function SupplierCostActionsCell({ row, busy, isZh, onEdit, onRemove }) {
  return (
    <td className="ui-td text-right">
      <button
        type="button"
        className="ui-btn-secondary ui-btn-sm"
        onClick={() => onEdit(row.quote || { channel: row.channel, model: row.model })}
      >
        {row.quote ? (isZh ? '编辑报价' : 'Edit quote') : (isZh ? '补充报价' : 'Add quote')}
      </button>
      {row.quote && (
        <button
          type="button"
          className="p-2 text-secondary hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
          aria-label={`${isZh ? '删除报价' : 'Delete quote'} ${row.channel} ${row.model}`}
          disabled={busy}
          onClick={() => onRemove(row)}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </td>
  );
}

function SupplierCostRow({ row, prices, modelRoutes, busy, lang, isZh, onEdit, onRemove }) {
  return (
    <tr className="border-b border-light align-top">
      <td className="ui-td">
        <p className="font-medium text-primary">{row.channel}</p>
        <p className="mt-1 font-mono break-all">{row.model}</p>
      </td>
      <td className="ui-td">
        <SupplierQuoteSummary quote={row.quote} lang={lang} />
      </td>
      <td className="ui-td space-y-3">
        {row.routes.length ? (
          row.routes.map((binding) => (
            <RouteRetailBinding
              key={binding.model}
              binding={binding}
              quote={row.quote}
              prices={prices}
              modelRoutes={modelRoutes}
              isZh={isZh}
            />
          ))
        ) : (
          <span className="text-secondary">{isZh ? '尚未绑定公开路由' : 'No public route binding'}</span>
        )}
      </td>
      <td className="ui-td space-y-3">
        {row.routes.length
          ? row.routes.map((binding) => (
              <div key={binding.model}>
                <p className="font-mono mb-1">{binding.model}</p>
                <SpreadCell quote={row.quote} model={binding.model} prices={prices} modelRoutes={modelRoutes} isZh={isZh} />
              </div>
            ))
          : '—'}
      </td>
      <SupplierCostActionsCell row={row} busy={busy} isZh={isZh} onEdit={onEdit} onRemove={onRemove} />
    </tr>
  );
}

function SupplierCostToolbar({ search, onSearchChange, focusChannel, onClearFilter, isZh }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        className="ui-field sm:max-w-sm"
        aria-label={isZh ? '搜索采购报价' : 'Search purchase quotes'}
        placeholder={isZh ? '搜索渠道、上游模型或公开路由' : 'Search channel, upstream model or route'}
        value={search}
        onChange={(e) => onSearchChange(e.target.value)}
      />
      {focusChannel && (
        <button type="button" className="ui-btn-secondary" onClick={onClearFilter}>
          {focusChannel} · {isZh ? '清除筛选' : 'Clear filter'}
        </button>
      )}
    </div>
  );
}

function SupplierCostDataTable({ rows, prices, modelRoutes, busy, lang, isZh, onEdit, onRemove }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs text-left">
        <thead>
          <tr className="border-b border-light text-secondary">
            <th className="ui-th">{isZh ? '渠道 / 实际上游模型' : 'Channel / actual upstream model'}</th>
            <th className="ui-th">{isZh ? '采购报价' : 'Purchase quote'}</th>
            <th className="ui-th">{isZh ? '公开路由 / 对外默认售价' : 'Public route / default retail price'}</th>
            <th className="ui-th">{isZh ? '基准价差（售 − 采）' : 'Baseline spread (retail − purchase)'}</th>
            <th className="ui-th text-right">{isZh ? '操作' : 'Actions'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <SupplierCostRow
              key={row.key}
              row={row}
              prices={prices}
              modelRoutes={modelRoutes}
              busy={busy}
              lang={lang}
              isZh={isZh}
              onEdit={onEdit}
              onRemove={onRemove}
            />
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={5} className="py-8 text-center text-secondary">
                {isZh
                  ? '没有匹配的渠道模型；可新增合同报价，或先配置渠道和路由。'
                  : 'No matching channel models. Add a quote, or configure channels and routes.'}
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export default function SupplierCostTable({
  rows,
  prices,
  modelRoutes,
  search,
  onSearchChange,
  focusChannel,
  onClearFilter,
  loadError,
  loading,
  busy,
  lang = 'zh',
  onEdit,
  onRemove,
}) {
  const isZh = lang === 'zh';
  return (
    <>
      <SupplierCostToolbar
        search={search}
        onSearchChange={onSearchChange}
        focusChannel={focusChannel}
        onClearFilter={onClearFilter}
        isZh={isZh}
      />
      {loadError ? (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">{loadError}</p>
      ) : loading ? (
        <p className="text-sm text-secondary">{isZh ? '正在加载采购报价…' : 'Loading purchase quotes…'}</p>
      ) : (
        <SupplierCostDataTable
          rows={rows}
          prices={prices}
          modelRoutes={modelRoutes}
          busy={busy}
          lang={lang}
          isZh={isZh}
          onEdit={onEdit}
          onRemove={onRemove}
        />
      )}
    </>
  );
}
