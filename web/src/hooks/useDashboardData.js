import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '../api/client';

async function readDashboardJson(fetcher, url) {
  const res = await fetcher(url);
  const json = await res.json();
  if (!res.ok || json.code !== 0) throw new Error(json.error || 'Dashboard request failed');
  return json.data;
}

function loadDismissedAttentions() {
  try {
    return JSON.parse(localStorage.getItem('airoute_dismissed_attention') || '[]');
  } catch {
    return [];
  }
}

function useDashboardLivePolling(adminFetch, LIVE_POLL_MS) {
  const [liveStats, setLiveStats] = useState(null);

  useEffect(() => {
    let mounted = true;
    let timer = null;
    let inFlight = false;
    const fetcher = adminFetch || apiFetch;

    const load = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        const res = await fetcher('/api/v1/admin/stats/live');
        const json = res && res.ok ? await res.json() : null;
        if (!mounted) return;
        const data = json && json.code === 0 ? json.data : null;
        setLiveStats(data && typeof data === 'object' && !Array.isArray(data) ? data : null);
      } catch {
        if (mounted) setLiveStats(null);
      } finally {
        inFlight = false;
      }
    };

    const stop = () => { if (timer !== null) { clearInterval(timer); timer = null; } };
    const start = () => { if (timer === null) timer = setInterval(load, LIVE_POLL_MS); };
    const onVisibilityChange = () => {
      if (document.hidden) { stop(); return; }
      start();
      load();
    };

    load();
    if (!document.hidden) start();
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      mounted = false;
      stop();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [adminFetch, LIVE_POLL_MS]);

  return liveStats;
}

function useDashboardFetchers({
  adminFetch, selectedKey, timeframe, logsRequestRef, tsRequestRef,
  setKeyStats, setRecentLogs, setRecentLogsLoading, setStatsKey, setTimeseriesData, setTimeseriesLoading,
}) {
  const fetchKeyScopedData = useCallback(async () => {
    const request = ++logsRequestRef.current;
    const fetcher = adminFetch || apiFetch;
    // `selectedKey` holds the numeric key id (string form); backend resolves it
    // via `key_id` rather than the public key mask.
    const suffix = selectedKey ? `&key_id=${encodeURIComponent(selectedKey)}` : '';
    setRecentLogsLoading(true);
    const results = await Promise.allSettled([
      readDashboardJson(fetcher, `/api/v1/admin/logs?limit=10&count=0&facets=0${suffix}`),
      selectedKey
        ? readDashboardJson(fetcher, `/api/v1/admin/stats/overview?key_id=${encodeURIComponent(selectedKey)}`)
        : Promise.resolve(null),
    ]);
    if (request !== logsRequestRef.current) return false;
    setRecentLogs(results[0].status === 'fulfilled' && Array.isArray(results[0].value) ? results[0].value : []);
    setKeyStats(results[1].status === 'fulfilled' ? results[1].value : null);
    setStatsKey(selectedKey);
    setRecentLogsLoading(false);
    return results.every((r) => r.status === 'fulfilled');
  }, [selectedKey, adminFetch, logsRequestRef, setKeyStats, setRecentLogs, setRecentLogsLoading, setStatsKey]);

  const fetchTimeseries = useCallback(async () => {
    const request = ++tsRequestRef.current;
    const fetcher = adminFetch || apiFetch;
    const suffix = selectedKey ? `&key_id=${encodeURIComponent(selectedKey)}` : '';
    setTimeseriesLoading(true);
    try {
      const data = await readDashboardJson(fetcher, `/api/v1/admin/stats/timeseries?timeframe=${timeframe}${suffix}`);
      if (request !== tsRequestRef.current) return false;
      setTimeseriesData(data && typeof data === 'object' && Array.isArray(data.buckets) ? data : null);
      setTimeseriesLoading(false);
      return true;
    } catch {
      if (request !== tsRequestRef.current) return false;
      setTimeseriesData(null);
      setTimeseriesLoading(false);
      return false;
    }
  }, [selectedKey, timeframe, adminFetch, tsRequestRef, setTimeseriesData, setTimeseriesLoading]);

  const fetchDashboard = useCallback(async () => {
    const [logsOk, tsOk] = await Promise.all([fetchKeyScopedData(), fetchTimeseries()]);
    return logsOk && tsOk;
  }, [fetchKeyScopedData, fetchTimeseries]);

  return { fetchKeyScopedData, fetchTimeseries, fetchDashboard };
}

function useDashboardSyncEffects({
  DASHBOARD_REFRESH_MS, fetchDashboard, fetchKeyScopedData, fetchTimeseries, logsRequestRef,
  propSelectedKey, setHoveredBucketIdx, setKeyStats, setRecentLogs, setSelectedKey, setTimeseriesData, tsRequestRef,
}) {
  useEffect(() => {
    if (propSelectedKey !== undefined) setSelectedKey(propSelectedKey || '');
  }, [propSelectedKey, setSelectedKey]);

  useEffect(() => {
    const reqRef = logsRequestRef;
    setKeyStats(null);
    setTimeseriesData(null);
    setRecentLogs([]);
    setHoveredBucketIdx(null);
    fetchKeyScopedData();
    return () => { ++reqRef.current; };
  }, [fetchKeyScopedData, logsRequestRef, setHoveredBucketIdx, setKeyStats, setRecentLogs, setTimeseriesData]);

  useEffect(() => {
    const reqRef = tsRequestRef;
    setHoveredBucketIdx(null);
    fetchTimeseries();
    return () => { ++reqRef.current; };
  }, [fetchTimeseries, tsRequestRef, setHoveredBucketIdx]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) fetchDashboard();
    }, DASHBOARD_REFRESH_MS);
    return () => clearInterval(timer);
  }, [fetchDashboard, DASHBOARD_REFRESH_MS]);
}

export default function useDashboardData({
  DASHBOARD_REFRESH_MS, LIVE_POLL_MS, adminFetch, onSelectKey, propSelectedKey,
}) {
  const [chartMetric, setChartMetric] = useState('requests');
  const [timeframe, setTimeframe] = useState('24h');
  const [hoveredBucketIdx, setHoveredBucketIdx] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState(null);
  const [timeseriesData, setTimeseriesData] = useState(null);
  const [timeseriesLoading, setTimeseriesLoading] = useState(false);
  const [selectedKey, setSelectedKey] = useState(propSelectedKey || '');
  const [keyStats, setKeyStats] = useState(null);
  const [dismissedAttentions, setDismissedAttentions] = useState(loadDismissedAttentions);
  const [recentLogs, setRecentLogs] = useState([]);
  const [recentLogsLoading, setRecentLogsLoading] = useState(false);
  const [statsKey, setStatsKey] = useState(null);
  const logsRequestRef = useRef(0);
  const tsRequestRef = useRef(0);
  const liveStats = useDashboardLivePolling(adminFetch, LIVE_POLL_MS);

  const handleDismissAttention = (itemKey) => {
    setDismissedAttentions((prev) => {
      const next = [...new Set([...prev, itemKey])];
      try { localStorage.setItem('airoute_dismissed_attention', JSON.stringify(next)); } catch {}
      return next;
    });
  };
  const { fetchKeyScopedData, fetchTimeseries, fetchDashboard } = useDashboardFetchers({
    adminFetch, selectedKey, timeframe, logsRequestRef, tsRequestRef,
    setKeyStats, setRecentLogs, setRecentLogsLoading, setStatsKey, setTimeseriesData, setTimeseriesLoading,
  });
  const handleSelectKeyDrilldown = (key) => { setSelectedKey(key); onSelectKey?.(key); };
  useDashboardSyncEffects({
    DASHBOARD_REFRESH_MS, fetchDashboard, fetchKeyScopedData, fetchTimeseries, logsRequestRef,
    propSelectedKey, setHoveredBucketIdx, setKeyStats, setRecentLogs, setSelectedKey, setTimeseriesData, tsRequestRef,
  });

  return {
    chartMetric, dismissedAttentions, fetchDashboard, handleDismissAttention, handleSelectKeyDrilldown,
    hoveredBucketIdx, keyStats, lastRefreshed, liveStats, recentLogs, recentLogsLoading, refreshing, selectedKey,
    setChartMetric, setHoveredBucketIdx, setLastRefreshed, setRefreshing, setTimeframe, statsKey, timeframe,
    timeseriesData, timeseriesLoading,
  };
}
