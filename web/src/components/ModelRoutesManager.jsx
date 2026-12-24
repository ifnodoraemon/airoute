import { Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import useModelRoutesState from '../hooks/useModelRoutesState';
import ModelRouteModal from './ModelRouteModal';
import ModelSetupGuide from './ModelSetupGuide';
import ModelRoutesToolbar from './models/ModelRoutesToolbar';
import ModelRoutesTable from './models/ModelRoutesTable';

function PermissionDeniedView({ isZh }) {
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="ui-page-title">
            {isZh ? '模型路由与分发' : 'Model Routes & Dispatch'}
          </h1>
          <p className="ui-page-subtitle">
            {isZh ? '仅超级管理员可查看与配置集群路由拓扑' : 'Cluster routing topology is restricted to administrators'}
          </p>
        </div>
      </div>
      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/60 dark:bg-amber-950/30 p-5 flex items-start space-x-3">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
        <div className="text-sm text-amber-800 dark:text-amber-200">
          <p className="font-semibold">
            {isZh ? '权限不足：无法加载模型路由配置' : 'Insufficient permissions to load model routes'}
          </p>
          <p className="mt-1 text-amber-700 dark:text-amber-300 text-xs">
            {isZh
              ? '该页面依赖管理员接口 (/admin/models/routes 与 /admin/channels)。你仍可在「模型定价」查看自己的费率，或在「Playground」直接调用模型。'
              : 'This page relies on admin-only endpoints. You can still review your own rates under Pricing, or call models from the Playground.'}
          </p>
        </div>
      </div>
    </div>
  );
}

export default function ModelRoutesManager({
  adminFetch,
  showToast,
  setCurrentTab,
  lang = 'zh',
  isAdmin = false,
}) {
  const isZh = lang === 'zh';
  const state = useModelRoutesState({ adminFetch, showToast, isAdmin, isZh });

  if (state.permissionDenied) {
    return <PermissionDeniedView isZh={isZh} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="ui-page-title">
            {isZh ? '模型路由与分发' : 'Model Routes & Dispatch'}
          </h1>
          <p className="ui-page-subtitle">
            {isZh ? '配置路由绑定、降级与定价' : 'Routing weights, fallbacks and pricing'}
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            type="button"
            onClick={state.fetchModelRoutes}
            disabled={state.loading}
            className="ui-btn-secondary ui-btn-sm"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-secondary ${state.loading ? 'animate-spin' : ''}`} />
            <span>{isZh ? '刷新' : 'Refresh'}</span>
          </button>
          <button
            type="button"
            onClick={state.handleOpenCreate}
            className="ui-btn-primary ui-btn-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{isZh ? '新建模型路由' : 'New Model Route'}</span>
          </button>
        </div>
      </div>

      <ModelSetupGuide lang={lang} />

      <ModelRoutesToolbar
        modalityTabs={state.modalityTabs}
        selectedModality={state.selectedModality}
        searchQuery={state.searchQuery}
        selectedCount={state.selectedModels.length}
        summary={state.summary}
        isZh={isZh}
        onSelectModality={(modality) => state.setFilters({ modality })}
        onSearchChange={(q) => state.setFilters({ q })}
        onBatchDelete={state.handleBatchDeleteRoutes}
        onClearSelection={() => state.setSelectedModels([])}
        onOpenEdit={state.handleOpenEdit}
      />

      <ModelRoutesTable
        totalRoutes={state.modelRoutes.length}
        filteredRoutes={state.filteredRoutes}
        selectedModels={state.selectedModels}
        setSelectedModels={state.setSelectedModels}
        searchQuery={state.searchQuery}
        selectedModalityLabel={state.selectedModalityLabel}
        expandedModel={state.expandedModel}
        setExpandedModel={state.setExpandedModel}
        copiedModel={state.copiedModel}
        allChannels={state.allChannels}
        pricingRates={state.pricingRates}
        probeResults={state.probeResults}
        probingModel={state.probingModel}
        supplierQuotes={state.supplierQuotes}
        quotesAvailable={state.quotesAvailable}
        setCurrentTab={setCurrentTab}
        lang={lang}
        isZh={isZh}
        onOpenCreate={state.handleOpenCreate}
        onResetFilters={state.resetFilters}
        onOpenEdit={state.handleOpenEdit}
        onDeleteRoute={state.handleDeleteRoute}
        onProbeRoute={state.handleProbeRoute}
        onCopy={state.copyToClipboard}
      />

      {state.activeEditRoute && (
        <ModelRouteModal
          isOpen={!!state.activeEditRoute}
          onClose={() => state.setActiveEditRoute(null)}
          modelRoute={state.activeEditRoute}
          allModels={state.allModelNames}
          allChannels={state.allChannels}
          onSaveSuccess={() => {
            state.fetchModelRoutes();
            state.setActiveEditRoute(null);
          }}
          adminFetch={adminFetch}
          showToast={showToast}
          lang={lang}
        />
      )}
    </div>
  );
}
