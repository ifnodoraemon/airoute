import { toCSV } from '../config';

export function getUncachedPromptTokens(record = {}) {
  if (record.uncached_prompt_tokens !== undefined) {
    return record.uncached_prompt_tokens;
  }
  return Math.max(0, (record.prompt_tokens || 0) - (record.cached_tokens || 0));
}

// formatDateTime emits an unambiguous UTC instant. The previous local
// "YYYY-MM-DD HH:MM:SS" string was interpreted by the server in its own
// timezone (UTC), shifting "today" by the browser's UTC offset.
function formatDateTime(date) {
  return date.toISOString();
}

// customToISO parses a zone-less custom bound (YYYY-MM-DD HH:MM:SS) entered in
// the operator's local time, or passes an already-zoned value through.
function customToISO(value) {
  if (!value) return '';
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
}

export function getTimeRangeDates(preset, customStart, customEnd) {
  const now = new Date();
  if (preset === 'today') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);
    return { start: formatDateTime(start), end: formatDateTime(now) };
  }
  if (preset === 'yesterday') {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1, 23, 59, 59);
    return { start: formatDateTime(start), end: formatDateTime(end) };
  }
  if (preset === '7d') {
    const start = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
    return { start: formatDateTime(start), end: formatDateTime(now) };
  }
  if (preset === 'month') {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    return { start: formatDateTime(start), end: formatDateTime(now) };
  }
  if (preset === 'custom') {
    return { start: customToISO(customStart), end: customToISO(customEnd) };
  }
  return { start: '', end: '' };
}

function buildCsvHeaders(isZh) {
  return [
    isZh ? '供应商名称' : 'Supplier Name',
    isZh ? '引擎类型' : 'Engine Type',
    isZh ? '接入状态' : 'Status',
    isZh ? '接口端点' : 'Base URL',
    isZh ? '调用总数' : 'Total Requests',
    isZh ? '成功调用数' : 'Success Requests',
    isZh ? '失败调用数' : 'Failed Requests',
    isZh ? '成功率(%)' : 'Success Rate (%)',
    isZh ? '未缓存输入Token' : 'Uncached Prompt Tokens',
    isZh ? '输出Token' : 'Completion Tokens',
    isZh ? '缓存Token' : 'Cached Tokens',
    isZh ? '生成速率(TPS)' : 'Tokens Per Second (TPS)',
    isZh ? '客户计费金额(元)' : 'Customer Charges (CNY)',
    isZh ? '平均时延(ms)' : 'Avg Duration (ms)',
    isZh ? '首字时延(ms)' : 'Avg TTFT (ms)',
  ];
}

export function exportReconciliationCsv(report, isZh, showToast) {
  if (!report || !report.suppliers || report.suppliers.length === 0) {
    showToast(isZh ? '暂无可导出的对账数据' : 'No data to export', 'warning');
    return;
  }
  const rows = report.suppliers.map((s) => [
    s.channel_name || '',
    s.channel_type || '',
    s.channel_status || '',
    s.base_url || '',
    s.total_requests || 0,
    s.success_requests || 0,
    s.failed_requests || 0,
    s.success_rate || 0,
    getUncachedPromptTokens(s),
    s.completion_tokens || 0,
    s.cached_tokens || 0,
    s.avg_tps || 0,
    (s.total_cost || 0).toFixed(4),
    s.avg_duration_ms || 0,
    s.avg_ttft_ms || 0,
  ]);
  // RFC 4180 escaping + formula-injection guard via the shared helper
  downloadCsv(toCSV(buildCsvHeaders(isZh), rows), 'reconciliation');
  showToast(isZh ? '已导出供应商对账单 CSV' : 'Reconciliation CSV exported', 'success');
}

export function purchaseCsv(suppliers) {
  const headers = [
    'channel', 'model', 'upstream_model', 'requests', 'success_requests', 'estimated_requests',
    'prompt_tokens', 'cached_tokens', 'cache_write_tokens', 'completion_tokens', 'revenue_currency',
    'input_cost_units_per_million', 'output_cost_units_per_million', 'cache_read_cost_units_per_million',
    'cache_write_cost_units_per_million', 'fixed_cost_units', 'revenue', 'quote_status', 'billing_mode', 'purchase_currency', 'estimated_cost',
    'estimated_profit', 'margin_percent',
  ];
  return toCSV(headers, suppliers.flatMap((s) => (s.models || []).map((m) => [
    s.channel_name, m.model, m.upstream_model, m.total_requests, m.success_requests, m.estimated_requests,
    m.prompt_tokens, m.cached_tokens, m.cache_write_tokens, m.completion_tokens, 'CNY',
    m.quote?.input_cost_units_per_million, m.quote?.output_cost_units_per_million,
    m.quote?.cache_read_cost_units_per_million, m.quote?.cache_write_cost_units_per_million,
    m.quote?.fixed_cost_units, m.total_cost, m.quote_status, m.billing_mode, m.purchase_currency, m.estimated_cost,
    m.estimated_profit, m.margin_percent,
  ])));
}

export function downloadCsv(csvContent, name) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `airoute_supplier_${name}_${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function matchesSupplierFilters(supplier, channelStatusFilter, trafficStatusFilter, searchQuery) {
  if (channelStatusFilter !== 'all' && supplier.channel_status !== channelStatusFilter) {
    return false;
  }
  const totalReqs = supplier.total_requests || 0;
  const failedReqs = supplier.failed_requests || 0;
  if (trafficStatusFilter === 'has_traffic' && totalReqs === 0) return false;
  if (trafficStatusFilter === 'no_traffic' && totalReqs > 0) return false;
  if (trafficStatusFilter === 'has_errors' && failedReqs === 0) return false;

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    const matchName = (supplier.channel_name || '').toLowerCase().includes(q);
    const matchType = (supplier.channel_type || '').toLowerCase().includes(q);
    const matchUrl = (supplier.base_url || '').toLowerCase().includes(q);
    const matchModel = (supplier.models || []).some((m) => (m.model || '').toLowerCase().includes(q));
    if (!matchName && !matchType && !matchUrl && !matchModel) return false;
  }
  return true;
}

export async function loadReconciliationReport({
  requestSeqRef, requestAbortRef, timePreset, customStart, customEnd,
  channelFilter, modelFilter, adminFetch, isZh, setLoading, setReport, setError,
}) {
  const seq = ++requestSeqRef.current;
  requestAbortRef.current?.abort();
  const controller = new AbortController();
  requestAbortRef.current = controller;
  const isCurrent = () => seq === requestSeqRef.current && !controller.signal.aborted;

  setLoading(true);
  try {
    const range = getTimeRangeDates(timePreset, customStart, customEnd);
    const params = new URLSearchParams();
    if (range.start) params.set('start_time', range.start);
    if (range.end) params.set('end_time', range.end);
    if (channelFilter !== 'all') params.set('channel', channelFilter);
    if (modelFilter !== 'all') params.set('model', modelFilter);

    const res = await adminFetch(
      `/api/v1/admin/channels/reconciliation?${params.toString()}`,
      { signal: controller.signal }
    );
    const data = await res.json();
    if (!isCurrent()) return;
    if (res.ok && data.code === 0) {
      setReport(data.data);
      setError('');
    } else {
      setError(data.error || (isZh ? '获取对账数据失败' : 'Failed to fetch reconciliation'));
    }
  } catch (err) {
    if (controller.signal.aborted || seq !== requestSeqRef.current) return;
    setError((isZh ? '网络请求异常: ' : 'Network error: ') + err.message);
  } finally {
    if (seq === requestSeqRef.current) setLoading(false);
    if (requestAbortRef.current === controller) requestAbortRef.current = null;
  }
}
