import { Activity, RefreshCw, Search, Filter, X } from 'lucide-react';
import ModelRouteCard from './StatusModelMatrixCard';

function ModelMatrixToolbar({ displayCount, rawCount, searchQuery, setSearchQuery, isZh }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold text-primary flex items-center space-x-2">
          <Activity className="w-4 h-4 text-brand-active" />
          <span>{isZh ? '模型路由与探针结果' : 'Model routes and probe results'}</span>
        </h3>
      </div>

      <div className="flex items-center space-x-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={isZh ? '搜索模型名称...' : 'Search model ID...'}
            className="ui-field ui-field-sm pl-8 pr-7 w-48 sm:w-56"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label={isZh ? '清空搜索' : 'Clear search'}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-secondary hover:text-primary p-0.5 cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <span className="ui-meta font-mono tabular-nums hidden sm:inline">
          {isZh ? `显示 ${displayCount} / ${rawCount}` : `Showing ${displayCount} / ${rawCount}`}
        </span>
      </div>
    </div>
  );
}

function ModelModalityTabs({ modalitiesList, selectedModality, setSelectedModality }) {
  return (
    <div className="flex items-center space-x-1.5 overflow-x-auto pb-1 text-xs">
      {modalitiesList.map((tab) => (
        <button
          key={tab.id}
          type="button"
          onClick={() => setSelectedModality(tab.id)}
          className={`px-3 py-1.5 rounded-lg font-medium transition cursor-pointer shrink-0 flex items-center space-x-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
            selectedModality === tab.id
              ? 'bg-brand text-white font-medium shadow-sm'
              : 'bg-surface border border-light text-secondary hover:bg-subtle'
          }`}
        >
          <span>{tab.label}</span>
          <span
            className={`text-xs px-1.5 py-0.2 rounded-full font-mono tabular-nums ${
              selectedModality === tab.id ? 'bg-white/20 text-white' : 'bg-subtle text-secondary'
            }`}
          >
            {tab.count}
          </span>
        </button>
      ))}
    </div>
  );
}

function ModelMatrixEmpty({
  loading,
  searchQuery,
  selectedModality,
  setSearchQuery,
  setSelectedModality,
  isZh,
}) {
  if (loading) {
    return (
      <div className="ui-card p-12 text-center ui-meta flex flex-col items-center justify-center space-y-2">
        <RefreshCw className="w-5 h-5 text-brand-active animate-spin" />
        <p>{isZh ? '正在获取实时模型可用性状态...' : 'Fetching live model health telemetry...'}</p>
      </div>
    );
  }
  return (
    <div className="ui-card p-12 text-center ui-meta space-y-2">
      <Filter className="w-8 h-8 text-secondary/60 mx-auto" />
      <p>{isZh ? '未找到符合条件的大模型服务' : 'No matching models found'}</p>
      {(searchQuery || selectedModality !== 'all') && (
        <button
          type="button"
          onClick={() => {
            setSearchQuery('');
            setSelectedModality('all');
          }}
          className="text-brand-active hover:underline text-xs font-semibold cursor-pointer"
        >
          {isZh ? '清空筛选条件' : 'Clear filters'}
        </button>
      )}
    </div>
  );
}

export default function StatusModelMatrix({
  rawModels,
  displayModels,
  modalitiesList,
  selectedModality,
  setSelectedModality,
  searchQuery,
  setSearchQuery,
  loading,
  copiedModel,
  onCopyModel,
  getModelMetrics,
  t,
  isZh,
}) {
  return (
    <div className="space-y-4">
      <ModelMatrixToolbar
        displayCount={displayModels.length}
        rawCount={rawModels.length}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        isZh={isZh}
      />

      <ModelModalityTabs
        modalitiesList={modalitiesList}
        selectedModality={selectedModality}
        setSelectedModality={setSelectedModality}
      />

      {displayModels.length === 0 ? (
        <ModelMatrixEmpty
          loading={loading}
          searchQuery={searchQuery}
          selectedModality={selectedModality}
          setSearchQuery={setSearchQuery}
          setSelectedModality={setSelectedModality}
          isZh={isZh}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {displayModels.map((mr) => (
            <ModelRouteCard
              key={mr.model}
              mr={mr}
              metrics={getModelMetrics(mr.model)}
              copiedModel={copiedModel}
              onCopyModel={onCopyModel}
              t={t}
              isZh={isZh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
