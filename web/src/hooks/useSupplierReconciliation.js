import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  downloadCsv,
  exportReconciliationCsv,
  getTimeRangeDates,
  getUncachedPromptTokens,
  loadReconciliationReport,
  matchesSupplierFilters,
  purchaseCsv,
} from './useSupplierReconciliationHelpers';

export { getUncachedPromptTokens, getTimeRangeDates, purchaseCsv };

function useReconciliationFilters() {
  const [timePreset, setTimePreset] = useState('all');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [channelStatusFilter, setChannelStatusFilter] = useState('all');
  const [trafficStatusFilter, setTrafficStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  const handleResetFilters = useCallback(() => {
    setTimePreset('all');
    setCustomStart('');
    setCustomEnd('');
    setChannelFilter('all');
    setModelFilter('all');
    setChannelStatusFilter('all');
    setTrafficStatusFilter('all');
    setSearchQuery('');
  }, []);

  const hasActiveFilters = timePreset !== 'all'
    || channelFilter !== 'all'
    || modelFilter !== 'all'
    || channelStatusFilter !== 'all'
    || trafficStatusFilter !== 'all'
    || searchQuery.trim() !== '';

  return {
    timePreset, setTimePreset, customStart, setCustomStart, customEnd, setCustomEnd,
    channelFilter, setChannelFilter, modelFilter, setModelFilter,
    channelStatusFilter, setChannelStatusFilter, trafficStatusFilter, setTrafficStatusFilter,
    searchQuery, setSearchQuery, handleResetFilters, hasActiveFilters,
  };
}

export default function useSupplierReconciliation({ adminFetch, showToast, isZh }) {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [expandedSuppliers, setExpandedSuppliers] = useState({});
  const filters = useReconciliationFilters();
  const { timePreset, customStart, customEnd, channelFilter, modelFilter, channelStatusFilter, trafficStatusFilter, searchQuery } = filters;

  // Abort superseded requests and guard with a monotonic sequence number.
  const requestSeqRef = useRef(0);
  const requestAbortRef = useRef(null);

  const fetchReconciliation = useCallback(() => loadReconciliationReport({
    requestSeqRef, requestAbortRef, timePreset, customStart, customEnd,
    channelFilter, modelFilter, adminFetch, isZh, setLoading, setReport, setError,
  }), [adminFetch, isZh, timePreset, customStart, customEnd, channelFilter, modelFilter]);

  useEffect(() => { fetchReconciliation(); }, [fetchReconciliation]);
  useEffect(() => () => {
    requestSeqRef.current += 1;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
  }, []);

  const toggleExpand = useCallback((channelName) => {
    setExpandedSuppliers((prev) => ({ ...prev, [channelName]: !prev[channelName] }));
  }, []);

  const summary = report?.summary || {};
  const allModelsList = useMemo(() => {
    const set = new Set();
    (report?.suppliers || []).forEach((s) => (s.models || []).forEach((m) => { if (m.model) set.add(m.model); }));
    return Array.from(set).sort();
  }, [report]);
  const suppliers = useMemo(() => (
    (report?.suppliers || []).filter((s) => matchesSupplierFilters(s, channelStatusFilter, trafficStatusFilter, searchQuery))
  ), [report, channelStatusFilter, trafficStatusFilter, searchQuery]);

  return {
    loading, report, error, summary,
    summaryUncachedPrompt: getUncachedPromptTokens(summary),
    allModelsList, suppliers, expandedSuppliers, ...filters,
    toggleExpand, fetchReconciliation,
    handleExportCSV: () => exportReconciliationCsv({ suppliers }, isZh, showToast),
    handleExportCosts: () => downloadCsv(purchaseCsv(suppliers), 'costs'),
  };
}
