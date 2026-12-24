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
import { EXPORT_MAX_ROWS, fetchPaginatedLogsForExport, normalizeLogFacets } from '../lib/logsQueryParams';
import {
  runBatchDeleteLogs,
  runClearLogs,
  runDeleteSingleLog,
  runFetchLogs,
  runFetchRecentLogs,
} from './useLogsDataHelpers';

// Server-side page size for the audit log table. Exported because the view
// renders the same number in its pagination control.
export const LOG_PAGE_SIZE = 50;

export function useLogsData({ filters, showToast, isZh }) {
  const [logs, setLogs] = useState([]);
  const [recentLogs, setRecentLogs] = useState([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logOffset, setLogOffset] = useState(0);
  const [logLoading, setLogLoading] = useState(false);
  const [logError, setLogError] = useState('');
  const [logFacets, setLogFacets] = useState(() => normalizeLogFacets(null));
  const [selectedLogIds, setSelectedLogIds] = useState([]);

  const logOffsetRef = useRef(0);
  const generationRef = useRef(0);
  const requestRef = useRef(0);
  const selectionSignatureRef = useRef('');
  const filtersRef = useRef(filters);
  useEffect(() => { filtersRef.current = filters; }, [filters]);

  const fetchLogs = useCallback(async (override = {}, overrideToken) => runFetchLogs({
    correlationType: filters.correlation_type, end: filters.end, filtersRef, generationRef, isZh,
    logOffsetRef, override, overrideToken, pageSize: LOG_PAGE_SIZE, range: filters.range, requestRef,
    selectionSignatureRef, session: filters.session, setLogError, setLogFacets, setLogLoading,
    setLogOffset, setLogs, setLogTotal, setSelectedLogIds, start: filters.start,
    // The filter values above are intentional dependencies (see header note).
  }), [filters.range, filters.session, filters.correlation_type, filters.start, filters.end, isZh]);

  const fetchAllLogsForExport = useCallback(async (maxRows = EXPORT_MAX_ROWS, onProgress) => {
    const generation = generationRef.current;
    return fetchPaginatedLogsForExport({
      apiFetch, facets: filtersRef.current || {}, maxRows, onProgress,
      isCancelled: () => generation !== generationRef.current,
    });
  }, []);

  const goToOffset = useCallback((nextOffset) => { logOffsetRef.current = nextOffset; setLogOffset(nextOffset); }, []);
  const resetOffset = useCallback(() => { logOffsetRef.current = 0; setLogOffset(0); }, []);
  const reset = useCallback(() => {
    generationRef.current += 1;
    requestRef.current += 1;
    selectionSignatureRef.current = '';
    setLogFacets(normalizeLogFacets(null));
    setLogs([]); setRecentLogs([]); setLogTotal(0); setLogError('');
    logOffsetRef.current = 0; setLogOffset(0); setSelectedLogIds([]);
  }, []);

  // Dedicated unfiltered loader for the overview dashboard's recent stream.
  const fetchRecentLogs = useCallback(
    async (overrideToken) => runFetchRecentLogs({ generationRef, overrideToken, setRecentLogs }),
    [],
  );
  const handleBatchDeleteLogs = useCallback(
    () => runBatchDeleteLogs({ fetchLogs, isZh, selectedLogIds, setSelectedLogIds, showToast }),
    [selectedLogIds, isZh, showToast, fetchLogs],
  );
  const handleClearLogs = useCallback(
    () => runClearLogs({ fetchLogs, isZh, setSelectedLogIds, showToast }),
    [isZh, showToast, fetchLogs],
  );
  const handleDeleteSingleLog = useCallback(
    (id) => runDeleteSingleLog({ fetchLogs, id, isZh, setSelectedLogIds, showToast }),
    [isZh, showToast, fetchLogs],
  );

  return {
    selectedLogIds, setSelectedLogIds, handleBatchDeleteLogs, handleClearLogs, handleDeleteSingleLog,
    logs, recentLogs, fetchRecentLogs, logTotal, logOffset, logLoading, logError, logFacets,
    fetchLogs, fetchAllLogsForExport, goToOffset, resetOffset, reset,
  };
}
