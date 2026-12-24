import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Plus, RefreshCw } from 'lucide-react';
import { requestConfirm } from '../lib/confirmBus';
import SupplierCSVImport from './SupplierCSVImport';
import SupplierQuoteForm from './SupplierQuoteForm';
import SupplierCostTable from './reconciliation/SupplierCostTable';
import { procurementRows } from '../lib/supplierQuotes';

async function exportSupplierCSV(adminFetch, showToast) {
  try {
    const res = await adminFetch('/api/v1/admin/supplier-costs/export');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'supplier-costs.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  } catch (err) {
    showToast?.(err.message, 'error');
  }
}

function SupplierCostHeader({ isZh, quotedCount, missingCount, adminFetch, load, showToast, lang, loading, onAdd }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="text-sm font-semibold text-primary">
          {isZh ? '渠道采购报价' : 'Channel purchase quotes'}
        </h2>
        <p className="mt-1 text-xs text-secondary tabular-nums">
          {isZh
            ? `按渠道 + 实际上游模型登记。${quotedCount} 项已报价，${missingCount} 项未报价。`
            : `Quotes by channel + actual upstream model. ${quotedCount} configured; ${missingCount} missing.`}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <SupplierCSVImport adminFetch={adminFetch} onImported={load} showToast={showToast} lang={lang} />
        <button type="button" className="ui-btn-secondary" onClick={() => exportSupplierCSV(adminFetch, showToast)}>
          <Download className="w-3.5 h-3.5" />
          {isZh ? '导出 CSV' : 'Export CSV'}
        </button>
        <button type="button" className="ui-btn-secondary" onClick={load} disabled={loading} aria-label={isZh ? '刷新采购报价' : 'Refresh purchase quotes'}>
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
        </button>
        <button type="button" className="ui-btn-primary" onClick={onAdd}>
          <Plus className="w-3.5 h-3.5" />
          {isZh ? '新增采购报价' : 'Add purchase quote'}
        </button>
      </div>
    </div>
  );
}

function useSupplierQuotes(adminFetch, showToast, isZh) {
  const [quotes, setQuotes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await adminFetch('/api/v1/admin/supplier-costs');
      const body = await res.json();
      if (!res.ok || body.code !== 0) throw new Error(body.error || `HTTP ${res.status}`);
      setQuotes(Array.isArray(body.data) ? body.data : []);
    } catch (err) {
      setLoadError(err.message);
      showToast?.(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [adminFetch, showToast]);

  useEffect(() => { load(); }, [load]);

  const removeQuote = async (row, onDone) => {
    const confirmed = await requestConfirm({
      title: isZh ? '删除采购报价' : 'Delete purchase quote',
      description: isZh ? `删除 ${row.channel} / ${row.model} 的采购报价？` : `Delete purchase quote for ${row.channel} / ${row.model}?`,
    });
    if (!confirmed) return;
    setBusy(true);
    try {
      const res = await adminFetch(`/api/v1/admin/supplier-costs/${row.quote.id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok || body.code !== 0) throw new Error(body.error || `HTTP ${res.status}`);
      showToast?.(isZh ? '采购报价已删除' : 'Purchase quote deleted', 'success');
      onDone?.();
      await load();
    } catch (err) {
      showToast?.(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return { quotes, loading, loadError, busy, load, removeQuote };
}

export default function SupplierCostPanel({
  adminFetch, showToast, lang = 'zh', prices = [], channels = [],
  modelRoutes = [], focusChannel = '', focusModel = '', onClearTarget,
}) {
  const isZh = lang === 'zh';
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const { quotes, loading, loadError, busy, load, removeQuote } = useSupplierQuotes(adminFetch, showToast, isZh);

  const catalog = useMemo(() => procurementRows(channels, modelRoutes, quotes), [channels, modelRoutes, quotes]);
  const visible = catalog.filter(
    (row) =>
      (!focusChannel || row.channel === focusChannel) &&
      `${row.channel} ${row.model} ${row.routes.map((route) => route.model).join(' ')}`.toLowerCase().includes(search.toLowerCase())
  );
  const selected = editing || (focusModel
    ? quotes.find((row) => row.channel === focusChannel && row.model === focusModel) || { channel: focusChannel, model: focusModel }
    : null);
  const clear = () => { setEditing(null); onClearTarget?.(); };
  const quotedCount = catalog.filter((row) => row.quote).length;

  return (
    <section className="ui-card p-4 space-y-4">
      <SupplierCostHeader
        isZh={isZh} quotedCount={quotedCount} missingCount={catalog.length - quotedCount}
        adminFetch={adminFetch} load={load} showToast={showToast} lang={lang} loading={loading}
        onAdd={() => setEditing({ channel: focusChannel })}
      />
      <p className="text-xs text-secondary leading-relaxed">
        {isZh
          ? '采购报价是供应商合同的参考单价；对外售价按公开路由配置。下方仅比较同币种、同口径的默认售价与采购价，未计入分组、时段、缓存等折扣，价差不代表实际利润。'
          : 'Purchase quotes are contracted reference rates. Retail rates belong to public routes. Spreads compare default rates with the same currency and billing basis, before group, schedule or cache discounts; they are not actual profit.'}
      </p>
      {selected && !loading && !loadError && (
        <SupplierQuoteForm
          key={JSON.stringify([selected.channel, selected.model, selected.id])}
          initial={selected} channels={channels} catalog={catalog} adminFetch={adminFetch}
          showToast={showToast} lang={lang} onCancel={clear}
          onSaved={async () => { clear(); await load(); }}
        />
      )}
      <SupplierCostTable
        rows={visible} prices={prices} modelRoutes={modelRoutes} search={search} onSearchChange={setSearch}
        focusChannel={focusChannel} onClearFilter={clear} loadError={loadError} loading={loading}
        busy={busy} lang={lang} onEdit={setEditing} onRemove={(row) => removeQuote(row, clear)}
      />
      <p className="text-xs text-secondary/80">
        {isZh
          ? 'CSV 支持 currency、billing_mode（token / request）、cache_read_cost、cache_write_cost、fixed_cost；兼容原有人民币 Token 报价文件。'
          : 'CSV supports currency, billing_mode (token / request), cache_read_cost, cache_write_cost and fixed_cost. Legacy CNY token files remain supported.'}
      </p>
    </section>
  );
}
