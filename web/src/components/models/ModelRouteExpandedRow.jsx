import { Zap } from 'lucide-react';
import ThinkingCapabilitySummary from '../ThinkingCapabilitySummary';
import SupplierQuoteSummary from '../SupplierQuoteSummary';
import { openProcurement } from '../../lib/supplierQuotes';

function ExpandedProviderRow({ p, routeModel, probes, supplierQuotes, quotesAvailable, setCurrentTab, lang, isZh }) {
  const probe = probes.find((pr) => pr.channel_id === p.channel_id);
  const mappedModel = p.mapped_model || routeModel;
  const quote = supplierQuotes.find(
    (row) => row.channel === p.channel_name && row.model === mappedModel,
  );

  return (
    <tr className="ui-tr-hover">
      <td className="ui-td font-sans font-medium text-primary">{p.channel_name}</td>
      <td className="ui-td text-secondary">{p.channel_type}</td>
      <td className="ui-td text-brand-active font-semibold tabular-nums">
        {p.weight_percent ? `${p.weight_percent}%` : `${isZh ? '权重: ' : 'Weight: '}${p.weight}`}
      </td>
      <td className="ui-td text-secondary">{mappedModel}</td>
      <td className="ui-td min-w-44">
        <ThinkingCapabilitySummary capability={p.thinking} lang={lang} />
      </td>
      <td className="ui-td min-w-48">
        {quotesAvailable ? (
          <SupplierQuoteSummary quote={quote} lang={lang} />
        ) : (
          <p className="text-amber-700 dark:text-amber-300">
            {isZh ? '采购报价加载失败，请刷新' : 'Could not load quotes; refresh to retry'}
          </p>
        )}
        <button
          type="button"
          className="mt-2 text-brand-active hover:underline font-sans cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
          onClick={() => openProcurement(setCurrentTab, p.channel_name, mappedModel)}
        >
          {isZh
            ? (quote ? '编辑采购报价' : '配置采购报价')
            : (quote ? 'Edit purchase quote' : 'Set purchase quote')}
        </button>
      </td>
      <td className="ui-td text-right font-sans">
        {probe ? (
          <span
            className={`font-mono tabular-nums font-semibold ${
              probe.status === 'healthy'
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {probe.latency_ms} ms ({probe.status})
          </span>
        ) : (
          <span className="text-secondary bg-subtle px-1.5 py-0.5 rounded border border-light text-xs font-medium">
            {isZh ? '未探测' : 'Not probed'}
          </span>
        )}
      </td>
    </tr>
  );
}

function ExpandedProvidersTable({ providers, routeModel, probes, supplierQuotes, quotesAvailable, setCurrentTab, lang, isZh }) {
  return (
    <div className="border border-light rounded-xl overflow-x-auto bg-surface text-xs">
      <table className="w-full text-left">
        <thead className="bg-subtle/60 text-secondary text-xs border-b border-light">
          <tr>
            <th className="ui-th">{isZh ? '服务商名称' : 'Provider Name'}</th>
            <th className="ui-th">{isZh ? '服务引擎' : 'Engine'}</th>
            <th className="ui-th">{isZh ? '分流权重' : 'Weight'}</th>
            <th className="ui-th">{isZh ? '远端模型映射' : 'Remote Model'}</th>
            <th className="ui-th">{isZh ? '渠道模型思考能力' : 'Upstream thinking capability'}</th>
            <th className="ui-th">{isZh ? '渠道采购报价' : 'Purchase quote'}</th>
            <th className="ui-th text-right">{isZh ? '健康状态 / 探测延迟' : 'Health / Latency'}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-light/60 font-mono text-xs">
          {providers.map((p) => (
            <ExpandedProviderRow
              key={p.channel_id}
              p={p}
              routeModel={routeModel}
              probes={probes}
              supplierQuotes={supplierQuotes}
              quotesAvailable={quotesAvailable}
              setCurrentTab={setCurrentTab}
              lang={lang}
              isZh={isZh}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function ModelRouteExpandedRow({
  route,
  probes,
  probingModel,
  supplierQuotes,
  quotesAvailable,
  setCurrentTab,
  lang,
  isZh,
  onProbeRoute,
}) {
  const isProbing = probingModel === route.model;
  const providers = route.providers || [];

  return (
    <tr className="bg-subtle/40 border-b border-light">
      <td colSpan="6" className="py-4 px-8 space-y-3">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-primary tabular-nums">
            {isZh
              ? `上游服务商明细与实时连通性探测 (${providers.length})`
              : `Upstream Providers & Health Probing (${providers.length})`}
          </span>
          <button
            type="button"
            onClick={() => onProbeRoute(route.model)}
            disabled={isProbing}
            className="ui-btn-secondary ui-btn-sm"
          >
            <Zap className={`w-3 h-3 text-amber-500 ${isProbing ? 'animate-pulse' : ''}`} />
            <span>
              {isProbing
                ? (isZh ? '探测中...' : 'Probing...')
                : (isZh ? '测试所有下游延迟' : 'Test Downstream Latency')}
            </span>
          </button>
        </div>

        <ExpandedProvidersTable
          providers={providers}
          routeModel={route.model}
          probes={probes}
          supplierQuotes={supplierQuotes}
          quotesAvailable={quotesAvailable}
          setCurrentTab={setCurrentTab}
          lang={lang}
          isZh={isZh}
        />
      </td>
    </tr>
  );
}
