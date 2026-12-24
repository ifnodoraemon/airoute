import { useEffect, useMemo, useRef, useState } from 'react';
import { copyToClipboard, toCSV } from '../config';
import { buildLogsCsvPayload, downloadCsvFile } from '../lib/logFormatters';

const DEFAULT_FILTERS = {
  model: 'all',
  channel: 'all',
  status: 'all',
  cache: 'all',
  latency: 'all',
};

const NOOP = () => {};

function useLogsAutoRefresh(fetchLogs, autoRefreshInterval) {
  // Keep fetchLogs in a ref so App-level re-renders do not continuously reset
  // the polling interval timer before it can fire.
  const fetchLogsRef = useRef(fetchLogs);
  useEffect(() => {
    fetchLogsRef.current = fetchLogs;
  }, [fetchLogs]);

  useEffect(() => {
    if (!autoRefreshInterval || autoRefreshInterval <= 0) return undefined;
    const timer = setInterval(() => {
      if (!document.hidden) fetchLogsRef.current();
    }, autoRefreshInterval * 1000);
    return () => clearInterval(timer);
  }, [autoRefreshInterval]);
}

function useEscapeClose(menuOpen, setMenuOpen) {
  // Close the overflow menu on Escape (a backdrop handles outside clicks).
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, setMenuOpen]);
}

function computeAvailableOptions(facetValues, currentFilter) {
  const set = new Set(facetValues || []);
  if (currentFilter !== 'all') set.add(currentFilter);
  return Array.from(set).sort();
}

function computeFilterCounts(filters, timeRange, logFilter, sessionFilter) {
  const activeFilterCount = [
    filters.model !== 'all',
    filters.channel !== 'all',
    filters.status !== 'all',
    filters.cache !== 'all',
    filters.latency !== 'all',
    timeRange !== 'all',
  ].filter(Boolean).length;
  const totalActiveFilterCount = activeFilterCount + (logFilter ? 1 : 0) + (sessionFilter ? 1 : 0) + (filters.key_id ? 1 : 0);
  return { activeFilterCount, totalActiveFilterCount, hasActiveFilters: totalActiveFilterCount > 0 };
}

async function exportLogsToCsv({ displayedLogs, isZh, onExportAll, setExportProgress, showToast }) {
  let exportRows = displayedLogs;
  let truncated = false;
  if (onExportAll) {
    setExportProgress({ collected: 0, maxRows: 0 });
    try {
      const result = await onExportAll(undefined, ({ collected, maxRows }) =>
        setExportProgress({ collected, maxRows }),
      );
      exportRows = result?.rows || [];
      truncated = Boolean(result?.truncated);
    } catch (e) {
      if (showToast) showToast((isZh ? '导出失败: ' : 'Export failed: ') + e.message, 'warning');
      return;
    } finally {
      setExportProgress(null);
    }
  }
  if (!exportRows || exportRows.length === 0) {
    if (showToast) showToast(isZh ? '当前没有可导出的日志记录' : 'No logs available for export', 'warning');
    return;
  }
  const { headers, rows } = buildLogsCsvPayload(exportRows, isZh);
  downloadCsvFile(toCSV(headers, rows), `airoute-audit-logs-${new Date().toISOString().slice(0, 10)}.csv`);
  if (!showToast) return;
  if (truncated) {
    showToast(
      isZh
        ? `筛选结果超过导出上限，已导出前 ${exportRows.length} 条；请缩小时间范围后分段导出`
        : `Result set exceeds the export cap; exported the first ${exportRows.length} rows. Narrow the time range to export the rest.`,
      'warning',
    );
  } else {
    showToast(
      isZh
        ? `成功导出 ${exportRows.length} 条审计日志（全部匹配记录）`
        : `Exported ${exportRows.length} matching audit logs`,
      'success',
    );
  }
}

export function useLogsViewState({
  sessionFilter, setSessionFilter, logFilter, setLogFilter, logFilters, logFacets,
  setLogFilters, fetchLogs, timeRange, setTimeRange, displayedLogs, onExportAll, showToast, isZh,
}) {
  const [copiedId, setCopiedId] = useState('');
  const [autoRefreshInterval, setAutoRefreshInterval] = useState(10); // 0 (off), 5, 10, 30
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logViewMode, setLogViewMode] = useState('inference'); // 'inference' | 'system'
  const [exportProgress, setExportProgress] = useState(null);

  const filters = logFilters || DEFAULT_FILTERS;
  const setFilters = setLogFilters || NOOP;
  const { model: modelFilter, channel: channelFilter, status: statusFilter, cache: cacheFilter, latency: latencyFilter } = filters;

  const setModelFilter = (value) => setFilters({ model: value });
  const setChannelFilter = (value) => setFilters({ channel: value });
  const setStatusFilter = (value) => setFilters({ status: value });
  const setCacheFilter = (value) => setFilters({ cache: value });
  const setLatencyFilter = (value) => setFilters({ latency: value });

  useLogsAutoRefresh(fetchLogs, logViewMode === 'inference' ? autoRefreshInterval : 0);
  useEscapeClose(menuOpen, setMenuOpen);

  const copyWithFeedback = async (text, type = 'Trace ID') => {
    if (!text) return;
    await copyToClipboard(text);
    setCopiedId(text);
    setTimeout(() => setCopiedId(''), 2000);
    if (showToast) showToast(isZh ? `${type} 已复制到剪贴板` : `${type} copied to clipboard`, 'success');
  };

  // Facets cover the caller's entire audit history; keep deep-link values visible.
  const availableModels = useMemo(() => computeAvailableOptions(logFacets.models, modelFilter), [logFacets.models, modelFilter]);
  const availableChannels = useMemo(() => computeAvailableOptions(logFacets.channels, channelFilter), [logFacets.channels, channelFilter]);
  const { activeFilterCount, totalActiveFilterCount, hasActiveFilters } = computeFilterCounts(filters, timeRange, logFilter, sessionFilter);

  // Only reset filter state; the logs-tab effect owns issuing the refetch.
  const handleResetFilters = () => {
    setFilters({ key_id: '', ...DEFAULT_FILTERS });
    setLogFilter('');
    if (sessionFilter) setSessionFilter('');
    if (timeRange !== 'all') setTimeRange('all');
  };
  const handleExportCSV = () => exportLogsToCsv({ displayedLogs, isZh, onExportAll, setExportProgress, showToast });

  return {
    copiedId, autoRefreshInterval, setAutoRefreshInterval, showMoreFilters, setShowMoreFilters,
    menuOpen, setMenuOpen, logViewMode, setLogViewMode, exportProgress, filters, setFilters,
    modelFilter, channelFilter, statusFilter, cacheFilter, latencyFilter,
    setModelFilter, setChannelFilter, setStatusFilter, setCacheFilter, setLatencyFilter,
    availableModels, availableChannels, hasActiveFilters, activeFilterCount, totalActiveFilterCount,
    copyWithFeedback, handleResetFilters, handleExportCSV,
  };
}
