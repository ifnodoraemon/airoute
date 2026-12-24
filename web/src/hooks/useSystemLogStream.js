import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { apiFetch } from '../api/client';
import { copyToClipboard } from '../config';

export const VISIBLE_LOG_LIMIT = 300;
export const MAX_LOG_BUFFER = 2000;
const POLL_INTERVAL_MS = 5000;
const BASE_RETRY_MS = 2000;
const MAX_RETRY_MS = 30000;

function mergeUniqueLogs(prev, pending) {
  const seen = new Set(prev.map((item) => item.id));
  const merged = [...prev];
  for (const entry of pending) {
    if (!seen.has(entry.id)) {
      seen.add(entry.id);
      merged.push(entry);
    }
  }
  return merged.length > MAX_LOG_BUFFER ? merged.slice(-MAX_LOG_BUFFER) : merged;
}

function appendStreamEntry(entry, isPausedRef, pausedBufferRef, setLogs) {
  if (isPausedRef.current) {
    const buf = pausedBufferRef.current;
    if (!buf.some((item) => item.id === entry.id)) {
      buf.push(entry);
      if (buf.length > MAX_LOG_BUFFER) pausedBufferRef.current = buf.slice(-MAX_LOG_BUFFER);
    }
    return;
  }
  setLogs((prev) => {
    if (prev.some((item) => item.id === entry.id)) return prev;
    const next = [...prev, entry];
    return next.length > MAX_LOG_BUFFER ? next.slice(-MAX_LOG_BUFFER) : next;
  });
}

function matchesLogFilter(log, selectedLevel, selectedCategory, searchQuery) {
  if (selectedLevel !== 'ALL' && log.level !== selectedLevel) return false;
  if (selectedCategory !== 'all' && log.category !== selectedCategory) return false;
  if (!searchQuery.trim()) return true;

  const q = searchQuery.toLowerCase().trim();
  const baseMatch = [log.message, log.trace_id, log.node_id, log.category]
    .some((field) => (field || '').toLowerCase().includes(q));
  if (baseMatch) return true;
  if (!log.attrs) return false;
  return Object.entries(log.attrs).some(
    ([k, v]) => k.toLowerCase().includes(q) || String(v).toLowerCase().includes(q)
  );
}

function formatLogsForCopy(logs) {
  return logs
    .map((l) => (
      `[${new Date(l.timestamp).toISOString()}] [${l.level}] [${l.category || 'system'}] ${l.message} ${l.attrs ? JSON.stringify(l.attrs) : ''}`
    ))
    .join('\n');
}

function createLogPoller({ fetchRecentLogs, refs, isActive }) {
  const stopPolling = () => {
    if (refs.poll.current) {
      clearInterval(refs.poll.current);
      refs.poll.current = null;
    }
  };
  const startPolling = () => {
    if (refs.poll.current) return;
    refs.poll.current = setInterval(() => {
      if (!isActive() || refs.isPaused.current) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchRecentLogs();
    }, POLL_INTERVAL_MS);
  };
  return { startPolling, stopPolling };
}

function attachStreamHandlers({ source, refs, isActive, onOpen, onError, setLogs }) {
  source.onopen = () => {
    if (!isActive()) return;
    onOpen();
  };
  source.addEventListener('log', (event) => {
    if (!isActive()) return;
    try {
      appendStreamEntry(JSON.parse(event.data), refs.isPaused, refs.pausedBuffer, setLogs);
    } catch {}
  });
  source.onerror = () => {
    if (!isActive()) return;
    onError(source);
  };
}

function startLogStream({ fetchRecentLogs, refs, setLogs, setConnected, setReconnectAttempt }) {
  let active = true;
  let attempt = 0;
  const isActive = () => active;
  const { startPolling, stopPolling } = createLogPoller({ fetchRecentLogs, refs, isActive });

  const connect = () => {
    if (!active) return;
    // Session lives in an HttpOnly cookie; EventSource sends it via withCredentials.
    let source;
    try {
      source = new EventSource('/api/v1/admin/system/logs/stream', { withCredentials: true });
    } catch {
      startPolling();
      return;
    }
    refs.sse.current = source;
    attachStreamHandlers({
      source, refs, isActive, setLogs,
      onOpen: () => { attempt = 0; setReconnectAttempt(0); setConnected(true); stopPolling(); },
      onError: (errored) => {
        setConnected(false);
        try { errored.close(); } catch {}
        if (refs.sse.current === errored) refs.sse.current = null;
        attempt += 1;
        setReconnectAttempt(attempt);
        startPolling();
        const delay = Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** Math.min(attempt - 1, 4));
        if (refs.retry.current) clearTimeout(refs.retry.current);
        refs.retry.current = setTimeout(connect, delay);
      },
    });
  };

  connect();
  return () => {
    active = false;
    stopPolling();
    if (refs.retry.current) { clearTimeout(refs.retry.current); refs.retry.current = null; }
    if (refs.sse.current) { refs.sse.current.close(); refs.sse.current = null; }
  };
}

function useSyncInitialTrace(initialTraceId, setSearchQuery) {
  useEffect(() => { setSearchQuery(initialTraceId || ''); }, [initialTraceId, setSearchQuery]);
}

function usePausedLogFlush(isPaused, isPausedRef, pausedBufferRef, setLogs) {
  useEffect(() => {
    isPausedRef.current = isPaused;
    if (!isPaused && pausedBufferRef.current.length > 0) {
      const pending = pausedBufferRef.current;
      pausedBufferRef.current = [];
      setLogs((prev) => mergeUniqueLogs(prev, pending));
    }
  }, [isPaused, isPausedRef, pausedBufferRef, setLogs]);
}

function useLogAutoScroll(logs, isPaused, consoleContainerRef, followBottomRef) {
  useEffect(() => {
    if (isPaused || !followBottomRef.current) return;
    const container = consoleContainerRef.current;
    if (container) container.scrollTop = container.scrollHeight;
  }, [logs, isPaused, consoleContainerRef, followBottomRef]);
}

async function loadRecentLogs(adminFetch, setLoading, setLogs) {
  try {
    setLoading(true);
    const res = await (adminFetch || apiFetch)('/api/v1/admin/system/logs?limit=300');
    if (res && res.ok) {
      const json = await res.json();
      // Logs are returned newest first; reverse for terminal bottom-scroll.
      if (json && json.code === 0 && Array.isArray(json.data)) setLogs(json.data.slice().reverse());
    }
  } catch {
    // Quietly ignore
  } finally {
    setLoading(false);
  }
}

export default function useSystemLogStream({ adminFetch, initialTraceId = '', showToast, isZh }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [searchQuery, setSearchQuery] = useState(initialTraceId || '');
  const [selectedLevel, setSelectedLevel] = useState('ALL');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [selectedLog, setSelectedLog] = useState(null);
  const [copiedId, setCopiedId] = useState(false);
  const [connected, setConnected] = useState(false);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const consoleContainerRef = useRef(null);
  const sseRef = useRef(null);
  const retryRef = useRef(null);
  const pollRef = useRef(null);
  const copiedTimerRef = useRef(null);
  const followBottomRef = useRef(true);
  const isPausedRef = useRef(false);
  const pausedBufferRef = useRef([]);

  useSyncInitialTrace(initialTraceId, setSearchQuery);
  usePausedLogFlush(isPaused, isPausedRef, pausedBufferRef, setLogs);
  useEffect(() => () => { if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current); }, []);
  const fetchRecentLogs = useCallback(() => loadRecentLogs(adminFetch, setLoading, setLogs), [adminFetch]);
  useEffect(() => {
    fetchRecentLogs();
    return startLogStream({
      fetchRecentLogs,
      refs: { sse: sseRef, retry: retryRef, poll: pollRef, isPaused: isPausedRef, pausedBuffer: pausedBufferRef },
      setLogs, setConnected, setReconnectAttempt,
    });
  }, [fetchRecentLogs]);
  const handleConsoleScroll = useCallback(() => {
    const container = consoleContainerRef.current;
    if (container) followBottomRef.current = container.scrollHeight - container.scrollTop - container.clientHeight < 48;
  }, []);
  useLogAutoScroll(logs, isPaused, consoleContainerRef, followBottomRef);
  const filteredLogs = useMemo(
    () => logs.filter((l) => matchesLogFilter(l, selectedLevel, selectedCategory, searchQuery)),
    [logs, selectedLevel, selectedCategory, searchQuery]
  );
  // Render only the newest window; filters, copy, and counters use the full set.
  const visibleLogs = useMemo(() => filteredLogs.slice(-VISIBLE_LOG_LIMIT), [filteredLogs]);
  const handleClear = useCallback(() => { pausedBufferRef.current = []; setLogs([]); setSelectedLog(null); }, []);
  const handleCopyLogs = useCallback(async () => {
    await copyToClipboard(formatLogsForCopy(filteredLogs));
    setCopiedId(true);
    if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    copiedTimerRef.current = setTimeout(() => setCopiedId(false), 2000);
    showToast?.(isZh ? '当前筛选日志已复制' : 'Logs copied to clipboard', 'success');
  }, [filteredLogs, isZh, showToast]);
  return {
    logs, filteredLogs, visibleLogs, loading, isPaused, setIsPaused,
    searchQuery, setSearchQuery, selectedLevel, setSelectedLevel,
    selectedCategory, setSelectedCategory, selectedLog, setSelectedLog,
    copiedId, connected, reconnectAttempt, consoleContainerRef,
    handleConsoleScroll, fetchRecentLogs, handleClear, handleCopyLogs,
  };
}
