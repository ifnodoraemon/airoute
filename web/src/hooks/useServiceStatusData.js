import { useState, useEffect, useCallback, useRef } from 'react';
import { copyToClipboard as crossOriginCopy } from '../config';
import {
  buildModalitiesList,
  buildRawModels,
  channelBreakerState,
  computeModelMetrics,
  hasTrippedService,
  loadPublicServiceStatus,
} from './useServiceStatusDataHelpers';

export { channelBreakerState };

// Public status polling cadence.
const AUTO_REFRESH_MS = 30000;

function useAutoRefreshTimer({ autoRefresh, nextAutoRefreshAtRef, refreshAll, setCountdown }) {
  // 30-second auto-refresh. Requests run in the timer callback, never inside a
  // state updater (an updater may be replayed, which duplicated requests).
  useEffect(() => {
    if (!autoRefresh) return undefined;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((nextAutoRefreshAtRef.current - Date.now()) / 1000));
      setCountdown(remaining);
      if (remaining > 0) return;
      nextAutoRefreshAtRef.current = Date.now() + AUTO_REFRESH_MS;
      refreshAll();
    };
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [autoRefresh, nextAutoRefreshAtRef, refreshAll, setCountdown]);
}

export default function useServiceStatusData({
  isLoggedIn, onRefresh, modelRoutes, channels, probeLatencies, showToast, isZh,
}) {
  const [publicData, setPublicData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(() => new Date());
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [countdown, setCountdown] = useState(30);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedModality, setSelectedModality] = useState('all');
  const [copiedModel, setCopiedModel] = useState('');

  const fetchPublicStatus = useCallback(
    () => loadPublicServiceStatus({ setLoading, setPublicData, setLastUpdated }),
    []
  );

  // Public page: anonymous visitors only reach public endpoints; console refresh requires login.
  const onRefreshRef = useRef(onRefresh);
  const isLoggedInRef = useRef(isLoggedIn);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
    isLoggedInRef.current = isLoggedIn;
  }, [onRefresh, isLoggedIn]);

  const nextAutoRefreshAtRef = useRef(Date.now() + AUTO_REFRESH_MS);
  const refreshAll = useCallback(() => {
    fetchPublicStatus();
    if (isLoggedInRef.current) onRefreshRef.current?.();
  }, [fetchPublicStatus]);

  useEffect(() => { refreshAll(); }, [refreshAll]);
  useAutoRefreshTimer({ autoRefresh, nextAutoRefreshAtRef, refreshAll, setCountdown });

  const handleManualRefresh = () => {
    nextAutoRefreshAtRef.current = Date.now() + AUTO_REFRESH_MS;
    setCountdown(Math.ceil(AUTO_REFRESH_MS / 1000));
    refreshAll();
    showToast?.(isZh ? '服务状态已实时刷新' : 'Service status refreshed', 'info');
  };

  const copyModelId = async (text) => {
    await crossOriginCopy(text);
    setCopiedModel(text);
    showToast?.(isZh ? `已复制模型名称: ${text}` : `Copied model ID: ${text}`, 'success');
    setTimeout(() => setCopiedModel(''), 2000);
  };

  const rawModels = buildRawModels(modelRoutes, publicData);
  const trimmedQuery = searchQuery.toLowerCase().trim();
  const displayModels = rawModels.filter((m) => (
    (!trimmedQuery || m.model.toLowerCase().includes(trimmedQuery))
    && (selectedModality === 'all' || m.modality === selectedModality)
  ));

  return {
    loading, lastUpdated, autoRefresh, setAutoRefresh, countdown,
    searchQuery, setSearchQuery, selectedModality, setSelectedModality,
    copiedModel, rawModels, displayModels,
    modalitiesList: buildModalitiesList(rawModels, isZh),
    anyTripped: hasTrippedService(channels, probeLatencies, publicData),
    getModelMetrics: (modelName) => computeModelMetrics(modelName, channels, probeLatencies),
    handleManualRefresh, copyModelId,
  };
}
