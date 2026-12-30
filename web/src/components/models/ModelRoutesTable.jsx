import { Fragment } from 'react';
import { Cpu, Plus, RefreshCw, Search } from 'lucide-react';
import { defaultRetailPrice } from '../../lib/modelPresentation';
import ModelRouteRow from './ModelRouteRow';
import ModelRouteExpandedRow from './ModelRouteExpandedRow';

function EmptyRoutesState({ totalRoutes, searchQuery, selectedModalityLabel, isZh, onOpenCreate, onResetFilters }) {
  return (
    <div className="p-12 text-center flex flex-col items-center justify-center space-y-3">
      {totalRoutes === 0 ? (
        <>
          <Cpu className="w-10 h-10 text-secondary/40" />
          <h4 className="font-medium text-sm text-primary">
            {isZh ? '尚未配置模型路由' : 'No model routes configured yet'}
          </h4>
          <p className="text-xs text-secondary max-w-sm">
            {isZh
              ? '新建模型路由后，即可为模型绑定上游服务商、分流权重与降级链路。'
              : 'Create a route to bind upstream providers, dispatch weights, and fallback chains to a model.'}
          </p>
          <button type="button" onClick={onOpenCreate} className="ui-btn-primary ui-btn-sm">
            <Plus className="w-3.5 h-3.5" />
            <span>{isZh ? '新建模型路由' : 'New Model Route'}</span>
          </button>
        </>
      ) : (
        <>
          <Search className="w-10 h-10 text-secondary/40" />
          <h4 className="font-medium text-sm text-primary">
            {isZh ? '当前筛选没有匹配的路由' : 'No routes match the current filters'}
          </h4>
          <p className="text-xs text-secondary max-w-md tabular-nums">
            {isZh
              ? `已配置的 ${totalRoutes} 条模型路由中，没有同时匹配关键词「${searchQuery || '全部'}」与模态「${selectedModalityLabel}」的项。`
              : `None of the ${totalRoutes} configured routes match "${searchQuery || 'all'}" under "${selectedModalityLabel}".`}
          </p>
          <button type="button" onClick={onResetFilters} className="ui-btn-secondary ui-btn-sm">
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isZh ? '清除筛选' : 'Clear filters'}</span>
          </button>
        </>
      )}
    </div>
  );
}

function ModelRoutesTableHeader({ filteredRoutes, selectedModels, setSelectedModels, isZh }) {
  return (
    <thead>
      <tr className="border-b border-light text-secondary bg-subtle/60">
        <th className="ui-th w-10 text-center">
          <input
            type="checkbox"
            className="rounded border-light text-brand focus:ring-brand/30 cursor-pointer"
            checked={filteredRoutes.length > 0 && selectedModels.length === filteredRoutes.length}
            onChange={(e) => setSelectedModels(e.target.checked ? filteredRoutes.map((r) => r.model) : [])}
          />
        </th>
        <th className="ui-th">{isZh ? '模型标识' : 'Model ID'}</th>
        <th className="ui-th">{isZh ? '上游服务商 (权重)' : 'Upstream Channels (Weight)'}</th>
        <th className="ui-th">{isZh ? '容灾降级' : 'Failover Target'}</th>
        <th className="ui-th">{isZh ? '对外售价 (输入/输出)' : 'Retail rates (Input/Output)'}</th>
        <th className="ui-th text-right">{isZh ? '操作' : 'Actions'}</th>
      </tr>
    </thead>
  );
}

function ModelRoutesTableBody({
  filteredRoutes, selectedModels, setSelectedModels, expandedModel, setExpandedModel,
  copiedModel, allChannels, pricingRates, probeResults, probingModel,
  supplierQuotes, quotesAvailable, setCurrentTab, lang, isZh,
  onOpenEdit, onDeleteRoute, onProbeRoute, onCopy,
}) {
  return (
    <tbody className="divide-y divide-light/60">
      {filteredRoutes.map((route) => {
        const isExpanded = expandedModel === route.model;
        const price = defaultRetailPrice(pricingRates, route.model) || route.retail_price;
        return (
          <Fragment key={route.model}>
            <ModelRouteRow
              route={route}
              isSelected={selectedModels.includes(route.model)}
              isExpanded={isExpanded}
              copiedModel={copiedModel}
              allChannels={allChannels}
              price={price}
              isZh={isZh}
              onToggleSelect={(checked) => setSelectedModels((prev) => (
                checked ? [...prev, route.model] : prev.filter((m) => m !== route.model)
              ))}
              onCopy={onCopy}
              onOpenPricing={() => { if (setCurrentTab) setCurrentTab('pricing'); }}
              onOpenEdit={onOpenEdit}
              onToggleExpand={() => setExpandedModel(isExpanded ? null : route.model)}
              onDelete={onDeleteRoute}
            />
            {isExpanded && (
              <ModelRouteExpandedRow
                route={route}
                probes={probeResults[route.model] || []}
                probingModel={probingModel}
                supplierQuotes={supplierQuotes}
                quotesAvailable={quotesAvailable}
                setCurrentTab={setCurrentTab}
                lang={lang}
                isZh={isZh}
                onProbeRoute={onProbeRoute}
              />
            )}
          </Fragment>
        );
      })}
    </tbody>
  );
}

export default function ModelRoutesTable(props) {
  if (props.filteredRoutes.length === 0) {
    return (
      <div className="ui-card overflow-hidden">
        <EmptyRoutesState
          totalRoutes={props.totalRoutes}
          searchQuery={props.searchQuery}
          selectedModalityLabel={props.selectedModalityLabel}
          isZh={props.isZh}
          onOpenCreate={props.onOpenCreate}
          onResetFilters={props.onResetFilters}
        />
      </div>
    );
  }

  return (
    <div className="ui-card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs min-w-[720px] [&_td]:px-3 [&_th]:px-3">
          <ModelRoutesTableHeader
            filteredRoutes={props.filteredRoutes}
            selectedModels={props.selectedModels}
            setSelectedModels={props.setSelectedModels}
            isZh={props.isZh}
          />
          <ModelRoutesTableBody {...props} />
        </table>
      </div>
    </div>
  );
}
