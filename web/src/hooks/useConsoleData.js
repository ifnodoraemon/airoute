// Owns the console's tenant-scoped data and the loader that refreshes it.
// Supports full refresh (initial load, manual refresh, post-mutation) as well as
// tab-scoped background polling to avoid redundant full-table fetches on idle tabs.

import { useCallback, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../api/client';
import { getStoredUser } from '../api/session';
import { inferClientModality } from '../lib/modelModality';

const SKIPPED = Object.freeze({ skipped: true });
const DEFAULT_GROUP_MULTIPLIERS = { default: 1.0, vip: 0.8, enterprise: 1.5 };

export function endpointsForBackgroundTab(tab, isAdminSession) {
  switch (tab) {
    case 'dashboard':
    case 'my-usage':
      return { channels: isAdminSession, keys: true, stats: true, models: false, routes: false, pricing: false };
    case 'channels':
      return { channels: isAdminSession, keys: false, stats: false, models: true, routes: false, pricing: false };
    case 'routes':
      return { channels: isAdminSession, keys: false, stats: false, models: true, routes: isAdminSession, pricing: true };
    case 'pricing':
      return { channels: false, keys: false, stats: false, models: true, routes: false, pricing: true };
    case 'keys':
    case 'wallet':
      return { channels: false, keys: true, stats: true, models: false, routes: false, pricing: false };
    default:
      return { channels: false, keys: false, stats: true, models: false, routes: false, pricing: false };
  }
}

function applyPricingPayload(pricingRes, setPrices, setGroupMultipliers, setPricingGroups) {
  if (pricingRes.skipped || pricingRes.code !== 0 || !Array.isArray(pricingRes.data)) return;
  setPrices(pricingRes.data);
  const grpSet = new Set(['default']);
  if (pricingRes.group_multipliers && typeof pricingRes.group_multipliers === 'object') {
    setGroupMultipliers(pricingRes.group_multipliers);
    Object.keys(pricingRes.group_multipliers).forEach((g) => {
      if (g) grpSet.add(g.trim().toLowerCase());
    });
  }
  pricingRes.data.forEach((p) => {
    if (p.group_name) grpSet.add(p.group_name.trim().toLowerCase());
  });
  setPricingGroups(Array.from(grpSet));
}

function resolveChatModels(allModels, routes) {
  const matched = (routes || []).filter((r) => r.modality === 'chat').map((r) => r.model);
  if (matched.length > 0) return matched;
  return allModels.filter((m) => inferClientModality(m) === 'chat');
}

function useOnlineConnection(setConnection) {
  useEffect(() => {
    const update = () => setConnection((prev) => ({ ...prev, offline: !navigator.onLine }));
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [setConnection]);
}

function applyConsoleResults([chRes, keyRes, statsRes, mRes, routesRes, pricingRes], setters, modelRoutesRef) {
  if (!chRes.skipped && chRes.code === 0) setters.setChannels(chRes.data || []);
  if (!keyRes.skipped && keyRes.code === 0) setters.setKeys(keyRes.data || []);
  if (!statsRes.skipped && statsRes.code === 0) setters.setStats(statsRes.data || {});
  applyPricingPayload(pricingRes, setters.setPrices, setters.setGroupMultipliers, setters.setPricingGroups);
  const nextRoutes = !routesRes.skipped && routesRes.code === 0 ? (routesRes.data || []) : modelRoutesRef.current;
  if (!routesRes.skipped && routesRes.code === 0) setters.setModelRoutes(nextRoutes);
  if (!mRes.skipped && mRes.code === 0 && Array.isArray(mRes.data)) {
    setters.setModels(mRes.data);
    setters.setThinkingCapabilities(mRes.thinking || {});
    const effChat = resolveChatModels(mRes.data, nextRoutes);
    setters.setPlayModel((prev) => (prev && effChat.includes(prev) ? prev : (effChat[0] || '')));
  }
}

async function fetchConsoleScope(scope, getJSON) {
  return Promise.all([
    scope.channels ? getJSON('/api/v1/admin/channels') : Promise.resolve(SKIPPED),
    scope.keys ? getJSON('/api/v1/admin/keys') : Promise.resolve(SKIPPED),
    scope.stats ? getJSON('/api/v1/admin/stats/overview') : Promise.resolve(SKIPPED),
    scope.models ? getJSON('/api/v1/admin/models') : Promise.resolve(SKIPPED),
    scope.routes ? getJSON('/api/v1/admin/models/routes') : Promise.resolve(SKIPPED),
    scope.pricing ? getJSON('/api/v1/admin/pricing') : Promise.resolve(SKIPPED),
  ]);
}

async function loadConsoleRefresh({ adminUserRef, generationRef, modelRoutesRef, options, overrideToken, requestSeqRef, setters }) {
  const opts = overrideToken ? { token: overrideToken } : {};
  const generation = generationRef.current;
  const seq = ++requestSeqRef.current;
  const isCurrent = () => seq === requestSeqRef.current && generation === generationRef.current;
  let failed = false;
  const getJSON = (url) =>
    apiFetch(url, opts)
      .then((r) => {
        if (r.status >= 500) failed = true;
        return r.json();
      })
      .catch(() => {
        failed = true;
        return { code: 1 };
      });

  try {
    const role = adminUserRef.current?.role || getStoredUser()?.role;
    const isAdminSession = role === 'admin';
    const scope = options?.background
      ? endpointsForBackgroundTab(options.tab, isAdminSession)
      : { channels: isAdminSession, keys: true, stats: true, models: true, routes: isAdminSession, pricing: true };
    const results = await fetchConsoleScope(scope, getJSON);
    if (!isCurrent()) return false;
    applyConsoleResults(results, setters, modelRoutesRef);
  } catch (e) {
    failed = true;
    console.error('Fetch data failed:', e);
  }
  setters.setConnection({ ok: !failed, lastUpdated: Date.now(), offline: !navigator.onLine });
  return !failed;
}

export function useConsoleData({ adminUser }) {
  const [channels, setChannels] = useState([]);
  const [keys, setKeys] = useState([]);
  const [stats, setStats] = useState({});
  const [prices, setPrices] = useState([]);
  const [pricingGroups, setPricingGroups] = useState(['default']);
  const [groupMultipliers, setGroupMultipliers] = useState(DEFAULT_GROUP_MULTIPLIERS);
  const [modelRoutes, setModelRoutes] = useState([]);
  const [models, setModels] = useState([]);
  const [thinkingCapabilities, setThinkingCapabilities] = useState({});
  const [playModel, setPlayModel] = useState('');
  const [connection, setConnection] = useState({ ok: true, lastUpdated: null, offline: false });

  const modelRoutesRef = useRef([]);
  const adminUserRef = useRef(adminUser);
  const generationRef = useRef(0);
  const requestSeqRef = useRef(0);
  useEffect(() => { modelRoutesRef.current = modelRoutes; }, [modelRoutes]);
  useEffect(() => { adminUserRef.current = adminUser; }, [adminUser]);
  useOnlineConnection(setConnection);

  const reset = useCallback(() => {
    generationRef.current += 1;
    setChannels([]); setKeys([]); setStats({}); setPrices([]);
    setPricingGroups(['default']); setGroupMultipliers(DEFAULT_GROUP_MULTIPLIERS);
    setModelRoutes([]); setModels([]); setThinkingCapabilities({}); setPlayModel('');
  }, []);

  const refresh = useCallback(async (overrideToken, options = {}) => loadConsoleRefresh({
    adminUserRef, generationRef, modelRoutesRef, options, overrideToken, requestSeqRef,
    setters: {
      setChannels, setKeys, setStats, setPrices, setGroupMultipliers,
      setPricingGroups, setModelRoutes, setModels, setThinkingCapabilities, setPlayModel, setConnection,
    },
  }), []);

  return {
    channels, keys, stats, prices, pricingGroups, groupMultipliers, setGroupMultipliers,
    modelRoutes, models, thinkingCapabilities, playModel, setPlayModel, connection, refresh, reset,
  };
}
