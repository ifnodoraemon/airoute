import { apiFetch } from '../api/client';
import { requestConfirm } from '../lib/confirmBus';
import { buildLogsQuery, normalizeLogFacets } from '../lib/logsQueryParams';

export async function runFetchLogs({
  correlationType, end, filtersRef, generationRef, isZh, logOffsetRef, override,
  overrideToken, pageSize, range, requestRef, selectionSignatureRef, session,
  setLogError, setLogFacets, setLogLoading, setLogOffset, setLogs, setLogTotal, setSelectedLogIds, start,
}) {
  const opts = overrideToken ? { token: overrideToken } : {};
  const generation = generationRef.current;
  const request = ++requestRef.current;
  setLogLoading(true);
  try {
    const { params, offset, selectionSignature } = buildLogsQuery({
      range, session, start, end,
      current: { ...(filtersRef.current || {}), correlation_type: correlationType ?? filtersRef.current?.correlation_type },
      override, currentOffset: logOffsetRef.current, pageSize,
    });
    logOffsetRef.current = offset;
    setLogOffset((prev) => (prev === offset ? prev : offset));
    if (selectionSignature !== selectionSignatureRef.current) {
      selectionSignatureRef.current = selectionSignature;
      setSelectedLogIds((prev) => (prev.length > 0 ? [] : prev));
    }
    const res = await apiFetch(`/api/v1/admin/logs?${params.toString()}`, opts);
    const data = await res.json();
    if (generation !== generationRef.current || request !== requestRef.current) return false;
    if (res.ok && data.code === 0) {
      const rows = data.data || [];
      setLogs(rows);
      setLogFacets(normalizeLogFacets(data.facets));
      setLogTotal(typeof data.total === 'number' ? data.total : rows.length);
      setLogError('');
      return true;
    }
    setLogError(data?.error || (isZh ? '加载审计日志失败' : 'Failed to load audit logs'));
    return false;
  } catch (e) {
    console.error('Fetch logs failed:', e);
    if (generation === generationRef.current && request === requestRef.current) {
      setLogError((isZh ? '加载审计日志失败: ' : 'Failed to load audit logs: ') + e.message);
    }
    return false;
  } finally {
    if (generation === generationRef.current && request === requestRef.current) setLogLoading(false);
  }
}

export async function runFetchRecentLogs({ generationRef, overrideToken, setRecentLogs }) {
  const opts = overrideToken ? { token: overrideToken } : {};
  const generation = generationRef.current;
  try {
    const res = await apiFetch('/api/v1/admin/logs?limit=20&offset=0&count=0&facets=0', opts);
    const data = await res.json();
    if (generation !== generationRef.current) return;
    if (res.ok && data.code === 0 && Array.isArray(data.data)) setRecentLogs(data.data);
  } catch {}
}

export async function runBatchDeleteLogs({ fetchLogs, isZh, selectedLogIds, setSelectedLogIds, showToast }) {
  if (selectedLogIds.length === 0) return;
  const ok = await requestConfirm({
    title: isZh ? '批量删除调用日志' : 'Delete selected logs',
    description: isZh
      ? `确认删除选中的 ${selectedLogIds.length} 条调用日志？此操作无法撤销。`
      : `Delete the selected ${selectedLogIds.length} request logs? This cannot be undone.`,
    confirmLabel: isZh ? '删除' : 'Delete',
  });
  if (!ok) return;
  try {
    const res = await apiFetch('/api/v1/admin/logs/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: selectedLogIds }),
    });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      showToast(data.message || (isZh ? '已批量删除所选日志' : 'Selected logs deleted successfully'), 'success');
      setSelectedLogIds([]);
      fetchLogs();
    } else {
      showToast(data.error || (isZh ? '批量删除日志失败' : 'Failed to delete logs'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

export async function runClearLogs({ fetchLogs, isZh, setSelectedLogIds, showToast }) {
  const ok = await requestConfirm({
    title: isZh ? '清空所有调用日志' : 'Clear all request logs',
    description: isZh
      ? '此操作将永久删除全部调用历史，无法撤销。请输入 CLEAR 以确认。'
      : 'This permanently deletes all request history and cannot be undone. Type CLEAR to confirm.',
    confirmLabel: isZh ? '清空全部' : 'Clear all',
    requireText: 'CLEAR',
  });
  if (!ok) return;
  try {
    const res = await apiFetch('/api/v1/admin/logs/clear', { method: 'POST' });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      showToast(isZh ? '已清空全部调用历史日志' : 'All request logs cleared', 'success');
      setSelectedLogIds([]);
      fetchLogs();
    } else {
      showToast(data.error || (isZh ? '清空日志失败' : 'Failed to clear logs'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

export async function runDeleteSingleLog({ fetchLogs, id, isZh, setSelectedLogIds, showToast }) {
  try {
    const res = await apiFetch(`/api/v1/admin/logs/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (res.ok && data.code === 0) {
      showToast(isZh ? '已删除该条调用日志' : 'Request log deleted', 'success');
      setSelectedLogIds((prev) => prev.filter((x) => x !== id));
      fetchLogs();
    } else {
      showToast(data.error || (isZh ? '删除日志失败' : 'Failed to delete log'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}
