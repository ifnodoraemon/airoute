// Owns the audit-log data and the loaders that fill it.
//
// The filter state deliberately stays with the caller: filters are bound to the
// URL and rendered by the log toolbar. Loaders read the current filters through
// a ref to keep their identity stable while a poll is in flight.
//
// Subtlety: fetchLogs is recreated when range, session, or custom start/end
// dates change because polling effects depend on fetchLogs to trigger refetches.

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client';
import { requestConfirm } from '../lib/confirmBus';
import {
  EXPORT_MAX_ROWS,
  buildLogsQuery,
  fetchPaginatedLogsForExport,
  normalizeLogFacets,
} from '../lib/logsQueryParams';

// Server-side page size for the audit log table. Exported because the view
// renders the same number in its pagination control.
export const LOG_PAGE_SIZE = 50;

export function useLogsData({ filters, showToast, isZh }) {
  const [logs, setLogs] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logOffset, setLogOffset] = useState(0);
  const [logLoading, setLogLoading] = useState(false);
  // Last load failure so the console distinguishes empty results from errors.
  const [logError, setLogError] = useState('');
  const [logFacets, setLogFacets] = useState(() => normalizeLogFacets(null));
  const [selectedLogIds, setSelectedLogIds] = useState([]);

  const logOffsetRef = useRef(0);
  // Generation and request counters guard against stale out-of-order writes
  // and cross-session bleed after reset().
  const generationRef = useRef(0);
  const requestRef = useRef(0);
  const selectionSignatureRef = useRef('');

  const filtersRef = useRef(filters);
  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

  const fetchLogs = useCallback(async (override = {}, overrideToken) => {
    const opts = overrideToken ? { token: overrideToken } : {};
    const generation = generationRef.current;
    const request = ++requestRef.current;
    setLogLoading(true);
    try {
      const { params, offset, selectionSignature } = buildLogsQuery({
        range: filters.range,
        session: filters.session,
        start: filters.start,
        end: filters.end,
        current: {
          ...(filtersRef.current || {}),
          correlation_type: filters.correlation_type ?? filtersRef.current?.correlation_type,
        },
        override,
        currentOffset: logOffsetRef.current,
        pageSize: LOG_PAGE_SIZE,
      });

      logOffsetRef.current = offset;
      setLogOffset((prev) => (prev === offset ? prev : offset));

      if (selectionSignature !== selectionSignatureRef.current) {
        selectionSignatureRef.current = selectionSignature;
        setSelectedLogIds((prev) => (prev.length > 0 ? [] : prev));
      }

      const res = await apiFetch(`/api/v1/admin/logs?${params.toString()}`, opts);
      const data = await res.json();
      if (generation !== generationRef.current || request !== requestRef.current) {
        return false;
      }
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
      if (generation === generationRef.current && request === requestRef.current) {
        setLogLoading(false);
      }
    }
    // The filter values above are intentional dependencies (see header note).
  }, [filters.range, filters.session, filters.correlation_type, filters.start, filters.end, isZh]);

  const fetchAllLogsForExport = useCallback(async (maxRows = EXPORT_MAX_ROWS, onProgress) => {
    const generation = generationRef.current;
    return fetchPaginatedLogsForExport({
      apiFetch,
      facets: filtersRef.current || {},
      maxRows,
      onProgress,
      isCancelled: () => generation !== generationRef.current,
    });
  }, []);

  const goToOffset = useCallback((nextOffset) => {
    logOffsetRef.current = nextOffset;
    setLogOffset(nextOffset);
  }, []);

  const resetOffset = useCallback(() => {
    logOffsetRef.current = 0;
    setLogOffset(0);
  }, []);

  const reset = useCallback(() => {
    generationRef.current += 1;
    requestRef.current += 1;
    selectionSignatureRef.current = '';
    setLogFacets(normalizeLogFacets(null));
    setLogs([]);
    setRecentLogs([]);
    setLogTotal(0);
    setLogError('');
    logOffsetRef.current = 0;
    setLogOffset(0);
    setSelectedLogIds([]);
  }, []);

  // Dedicated unfiltered loader for the overview dashboard's recent stream.
  const fetchRecentLogs = useCallback(async (overrideToken) => {
    const opts = overrideToken ? { token: overrideToken } : {};
    const generation = generationRef.current;
    try {
      const res = await apiFetch('/api/v1/admin/logs?limit=20&offset=0&count=0&facets=0', opts);
      const data = await res.json();
      if (generation !== generationRef.current) return;
      if (res.ok && data.code === 0 && Array.isArray(data.data)) {
        setRecentLogs(data.data);
      }
    } catch {}
  }, []);

  const handleBatchDeleteLogs = useCallback(async () => {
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
  }, [selectedLogIds, isZh, showToast, fetchLogs]);

  const handleClearLogs = useCallback(async () => {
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
  }, [isZh, showToast, fetchLogs]);

  const handleDeleteSingleLog = useCallback(async (id) => {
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
  }, [isZh, showToast, fetchLogs]);

  return {
    selectedLogIds,
    setSelectedLogIds,
    handleBatchDeleteLogs,
    handleClearLogs,
    handleDeleteSingleLog,
    logs,
    recentLogs,
    fetchRecentLogs,
    logTotal,
    logOffset,
    logLoading,
    logError,
    logFacets,
    fetchLogs,
    fetchAllLogsForExport,
    goToOffset,
    resetOffset,
    reset,
  };
}
