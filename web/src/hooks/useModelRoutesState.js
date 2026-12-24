import { useCallback, useEffect, useState } from 'react';
import { copyToClipboard as crossOriginCopy } from '../config';
import useUrlFilters from './useUrlFilters';
import {
  batchDeleteModelRoutes,
  buildEditRoute,
  computeSummary,
  createEmptyRoute,
  deleteSingleModelRoute,
  filterModelRoutes,
  getModalityBadge,
  getModalityTabs,
  loadModelRoutesBundle,
  probeSingleModelRoute,
} from './useModelRoutesStateHelpers';

export { getModalityTabs, getModalityBadge };

export default function useModelRoutesState({ adminFetch, showToast, isAdmin, isZh }) {
  const [modelRoutes, setModelRoutes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [permissionDenied, setPermissionDenied] = useState(false);
  // Filter state lives in the URL so a filtered route list survives module switches.
  const [filters, setFilters, resetFilters] = useUrlFilters('routes', { q: '', modality: 'all' });
  const searchQuery = filters.q;
  const selectedModality = filters.modality || 'all';
  const [activeEditRoute, setActiveEditRoute] = useState(null);
  const [probingModel, setProbingModel] = useState(null);
  const [probeResults, setProbeResults] = useState({});
  const [copiedModel, setCopiedModel] = useState('');
  const [expandedModel, setExpandedModel] = useState(null);
  const [allChannels, setAllChannels] = useState([]);
  const [pricingRates, setPricingRates] = useState([]);
  const [supplierQuotes, setSupplierQuotes] = useState([]);
  const [quotesAvailable, setQuotesAvailable] = useState(false);
  const [selectedModels, setSelectedModels] = useState([]);

  const fetchModelRoutes = useCallback(() => loadModelRoutesBundle({
    isAdmin, adminFetch, showToast, isZh,
    setPermissionDenied, setLoading, setModelRoutes, setAllChannels,
    setQuotesAvailable, setSupplierQuotes, setPricingRates,
  }), [isAdmin, adminFetch, showToast, isZh]);

  useEffect(() => { fetchModelRoutes(); }, [fetchModelRoutes]);

  const handleBatchDeleteRoutes = () => batchDeleteModelRoutes({
    selectedModels, adminFetch, showToast, isZh, setSelectedModels, fetchModelRoutes,
  });
  const handleDeleteRoute = (modelName) => deleteSingleModelRoute({
    modelName, adminFetch, showToast, isZh, fetchModelRoutes,
  });
  const handleProbeRoute = (modelName) => probeSingleModelRoute({
    modelName, adminFetch, showToast, isZh, setProbingModel, setProbeResults,
  });
  const copyToClipboard = async (text) => {
    await crossOriginCopy(text);
    setCopiedModel(text);
    setTimeout(() => setCopiedModel(''), 2000);
  };
  const handleOpenEdit = (route) => setActiveEditRoute(buildEditRoute(route, pricingRates));
  const handleOpenCreate = () => setActiveEditRoute(createEmptyRoute());
  const modalityTabs = getModalityTabs(isZh);
  const selectedModalityLabel = (modalityTabs.find((tab) => tab.id === selectedModality) || modalityTabs[0]).label;
  const filteredRoutes = filterModelRoutes(modelRoutes, selectedModality, searchQuery);

  return {
    modelRoutes, loading, permissionDenied, searchQuery, selectedModality,
    setFilters, resetFilters, activeEditRoute, setActiveEditRoute,
    probingModel, probeResults, copiedModel, expandedModel, setExpandedModel,
    allChannels, pricingRates, supplierQuotes, quotesAvailable,
    selectedModels, setSelectedModels, modalityTabs, selectedModalityLabel,
    filteredRoutes, allModelNames: modelRoutes.map((r) => r.model),
    summary: computeSummary(modelRoutes, probeResults),
    fetchModelRoutes, handleBatchDeleteRoutes, handleDeleteRoute,
    handleOpenEdit, handleOpenCreate, handleProbeRoute, copyToClipboard,
  };
}
