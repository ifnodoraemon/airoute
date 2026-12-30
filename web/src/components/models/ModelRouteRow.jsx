import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Shield,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { getChannelModels } from './modelRouteFormHelpers';
import { getModalityBadge } from '../../hooks/useModelRoutesState';
import { thinkingPolicyText } from '../../lib/modelPresentation';

function getProviderWarning(provider, routeModel, allChannels, isZh) {
  const ch = allChannels.find((c) => c.id === provider.channel_id);
  if (!ch) return isZh ? '渠道不存在或已删除' : 'Channel missing';
  if (ch.status === 'inactive' || ch.status === 'disabled') {
    return isZh ? '渠道已停用' : 'Channel disabled';
  }
  const chModels = getChannelModels(ch);
  const mapped = provider.mapped_model || routeModel;
  if (chModels.length > 0 && !chModels.includes('*') && !chModels.includes(mapped)) {
    return isZh ? `渠道未声明模型: ${mapped}` : `Model undeclared: ${mapped}`;
  }
  return null;
}

function ProviderBadgesCell({ providers, routeModel, allChannels, isZh }) {
  return (
    <td className="ui-td">
      <div className="flex flex-wrap items-center gap-1.5">
        {providers.map((p) => {
          const warnMsg = getProviderWarning(p, routeModel, allChannels, isZh);
          const title = warnMsg || (p.mapped_model ? `${isZh ? '上游模型: ' : 'Upstream: '}${p.mapped_model}` : '');
          return (
            <span
              key={p.channel_id}
              className={`inline-flex items-center space-x-1 px-2 py-0.5 rounded-md border text-xs font-medium ${
                warnMsg
                  ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200'
                  : 'bg-subtle border-light/60 text-primary'
              }`}
              title={title}
            >
              {warnMsg && <ShieldAlert className="w-3 h-3 text-amber-500 shrink-0" />}
              <span>{p.channel_name}</span>
              <strong className={`${warnMsg ? 'text-amber-700 dark:text-amber-300' : 'text-brand-active'} font-mono tabular-nums font-semibold`}>
                {p.weight_percent ? `${p.weight_percent}%` : `${isZh ? '权重' : 'w:'}${p.weight}`}
              </strong>
            </span>
          );
        })}
        {providers.length === 0 && (
          <span className="text-rose-500 text-xs font-medium">{isZh ? '未绑定上游' : 'No Upstream'}</span>
        )}
      </div>
    </td>
  );
}

function RoutePricingCell({ route, price, isZh, onOpenPricing }) {
  const handleClick = (e) => {
    e.stopPropagation();
    onOpenPricing();
  };

  return (
    <td className="ui-td text-xs">
      {route.retail_price_source === 'wildcard' && (
        <p className="mb-1 text-secondary">
          {isZh ? '继承规则：' : 'Inherited rule: '}{route.retail_price?.model}
        </p>
      )}
      {route.retail_price_source === 'default' && (
        <p className="mb-1 text-amber-700 dark:text-amber-300">
          {isZh ? '系统兜底价，尚未配置售价' : 'System fallback; retail rate unconfigured'}
        </p>
      )}
      {price ? (
        <button
          type="button"
          onClick={handleClick}
          className="flex items-center space-x-1.5 text-xs hover:text-brand-active transition cursor-pointer group text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
          title={isZh ? '已配置专属定价，点击前往【定价管理】查看与编辑' : 'Click to view pricing'}
        >
          <span className="text-primary font-mono tabular-nums font-semibold group-hover:text-brand-active">
            ¥{price.prompt_price.toFixed(1)}/¥{price.completion_price.toFixed(1)}
          </span>
          {price.off_peak_enabled !== false && (
            <span className="bg-subtle border border-light text-secondary px-1.5 py-0.5 rounded font-medium text-xs">
              {isZh ? '闲时优惠' : 'Off-peak'}
            </span>
          )}
          <ArrowRight className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-brand-active transition-opacity" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center space-x-1 px-1.5 py-0.5 rounded text-xs font-medium bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800 cursor-pointer transition text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/35"
          title={isZh ? '未配置专属费率，当前回退至系统基准定价 (¥2.0/¥8.0)。点击前往【定价管理】配置专属定价！' : 'No explicit price set, fallback to system default. Click to configure.'}
        >
          <ShieldAlert className="w-2.5 h-2.5 text-amber-500 shrink-0" />
          <span>{isZh ? '未配专属价(基准)' : 'No Pricing'}</span>
          <ArrowRight className="w-2 h-2 text-amber-600 ml-0.5" />
        </button>
      )}
    </td>
  );
}

function RouteRowActionsCell({ route, isExpanded, isZh, onOpenEdit, onToggleExpand, onDelete }) {
  return (
    <td className="ui-td text-right space-x-1.5">
      <button type="button" onClick={() => onOpenEdit(route)} className="ui-btn-secondary ui-btn-sm">
        {isZh ? '配置分发' : 'Configure'}
      </button>
      <button
        type="button"
        onClick={onToggleExpand}
        className="p-1 rounded-lg hover:bg-subtle text-secondary hover:text-primary transition cursor-pointer inline-flex items-center align-middle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isExpanded ? (isZh ? '收起详情' : 'Collapse') : (isZh ? '展开服务商明细' : 'Expand Details')}
      >
        {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>
      <button
        type="button"
        onClick={() => onDelete(route.model)}
        className="p-1 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/50 text-secondary hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer inline-flex items-center align-middle focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        title={isZh ? '删除路由' : 'Delete Route'}
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </td>
  );
}

export default function ModelRouteRow({
  route, isSelected, isExpanded, copiedModel, allChannels, price, isZh,
  onToggleSelect, onCopy, onOpenPricing, onOpenEdit, onToggleExpand, onDelete,
}) {
  const badge = getModalityBadge(route.modality, isZh);
  const thinkingLabel = thinkingPolicyText(route.thinking_policy, isZh);

  return (
    <tr className="ui-tr-hover group">
      <td className="ui-td text-center" onClick={(e) => e.stopPropagation()}>
        <input
          type="checkbox"
          className="rounded border-light text-brand focus:ring-brand/30 cursor-pointer"
          checked={isSelected}
          onChange={(e) => { e.stopPropagation(); onToggleSelect(e.target.checked); }}
        />
      </td>
      <td className="ui-td font-medium text-primary">
        <div className="flex items-center space-x-1.5 whitespace-nowrap">
          <span className="font-mono text-xs text-primary font-semibold">{route.model}</span>
          <button
            type="button"
            onClick={() => onCopy(route.model)}
            className="text-secondary hover:text-brand-active transition cursor-pointer p-0.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            title={isZh ? '复制模型标识' : 'Copy model ID'}
          >
            {copiedModel === route.model ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          </button>
          <span className={`text-xs px-1.5 py-0.5 rounded border font-medium whitespace-nowrap ${badge.color}`}>{badge.label}</span>
        </div>
        {thinkingLabel && <p className="mt-1.5 text-[11px] font-normal text-secondary">{thinkingLabel}</p>}
      </td>
      <ProviderBadgesCell providers={route.providers || []} routeModel={route.model} allChannels={allChannels} isZh={isZh} />
      <td className="ui-td font-mono text-xs">
        {route.fallback_model ? (
          <span className="inline-flex items-center space-x-1 text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-2 py-0.5 rounded-md text-xs font-medium">
            <Shield className="w-3 h-3 text-sky-600 dark:text-sky-400" />
            <span>{isZh ? '降级: ' : 'Fallback: '}{route.fallback_model}</span>
          </span>
        ) : (
          <span className="text-xs text-secondary font-sans">{isZh ? '直通返回' : 'Direct Return'}</span>
        )}
      </td>
      <RoutePricingCell route={route} price={price} isZh={isZh} onOpenPricing={onOpenPricing} />
      <RouteRowActionsCell
        route={route}
        isExpanded={isExpanded}
        isZh={isZh}
        onOpenEdit={onOpenEdit}
        onToggleExpand={onToggleExpand}
        onDelete={onDelete}
      />
    </tr>
  );
}
