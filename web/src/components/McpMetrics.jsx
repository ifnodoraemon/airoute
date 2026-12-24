import { Cpu, Server, Globe, Check, Copy, Layers } from 'lucide-react';

function McpMasterSwitchMetric({ mcpSettings, handleToggleGlobalMcp, togglingGlobal, isZh }) {
  return (
    <div className="flex items-center gap-4">
      <div className="w-12 h-12 rounded-2xl bg-brand-selected text-brand-active border border-brand/25 flex items-center justify-center shrink-0 shadow-2xs">
        <Cpu className="w-6 h-6" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="ui-meta font-medium">{isZh ? '协议总闸状态' : 'Master Switch'}</div>
        <div className="flex items-center gap-2.5 mt-1">
          <button type="button" onClick={handleToggleGlobalMcp} disabled={togglingGlobal} className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${mcpSettings.mcp_enabled ? 'bg-brand' : 'bg-subtle border-light'}`} title={mcpSettings.mcp_enabled ? (isZh ? '点击关闭 MCP' : 'Click to disable MCP') : (isZh ? '点击开启 MCP' : 'Click to enable MCP')}>
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${mcpSettings.mcp_enabled ? 'translate-x-4' : 'translate-x-0'}`}
            />
          </button>
          <span className={`text-xs font-semibold ${mcpSettings.mcp_enabled ? 'text-brand-active' : 'text-secondary'}`}>
            {mcpSettings.mcp_enabled ? (isZh ? '已激活运行' : 'Active') : (isZh ? '已全局停用' : 'Disabled')}
          </span>
        </div>
      </div>
    </div>
  );
}

function McpSseEndpointMetric({ sseUrl, copiedKey, handleCopyText, isZh }) {
  return (
    <div className="flex items-center gap-4">
      <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-brand-active border border-blue-200/60 dark:border-blue-800/60 flex items-center justify-center shrink-0 shadow-2xs">
        <Globe className="w-6 h-6" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="ui-meta font-medium">{isZh ? '网关统一 SSE 端点' : 'SSE Gateway Endpoint'}</div>
        <div className="flex items-center gap-2 mt-1">
          <code className="px-2 py-0.5 rounded-md font-mono text-xs bg-subtle text-primary border border-light truncate">
            /mcp/sse
          </code>
          <button
            type="button"
            onClick={() => handleCopyText(sseUrl, 'sse-endpoint')}
            className="p-1 text-secondary hover:text-brand-active transition-colors rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            title={isZh ? '复制完整端点 URL' : 'Copy Full Endpoint URL'}
          >
            {copiedKey === 'sse-endpoint' ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function McpMetrics({
  copiedKey, handleCopyText, handleToggleGlobalMcp, isZh, mcpSettings, onlineServersCount, servers, sseUrl,
  togglingGlobal, totalToolsCount,
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 p-6 rounded-2xl border border-light bg-surface shadow-xs">
      <McpMasterSwitchMetric
        mcpSettings={mcpSettings} handleToggleGlobalMcp={handleToggleGlobalMcp}
        togglingGlobal={togglingGlobal} isZh={isZh}
      />
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-2xs">
          <Server className="w-6 h-6" />
        </div>
        <div>
          <div className="ui-meta font-medium">{isZh ? '已启用 MCP 服务' : 'Enabled Servers'}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-primary mt-0.5">
            {onlineServersCount} <span className="ui-meta font-normal">/ {servers.length} {isZh ? '已配置' : 'configured'}</span>
          </div>
        </div>
      </div>
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-blue-50 dark:bg-blue-950/40 text-brand-active border border-blue-200/60 dark:border-blue-800/60 flex items-center justify-center shrink-0 shadow-2xs">
          <Layers className="w-6 h-6" />
        </div>
        <div>
          <div className="ui-meta font-medium">{isZh ? '聚合工具总数' : 'Mounted Tools'}</div>
          <div className="text-lg font-bold font-mono tabular-nums text-primary mt-0.5">
            {totalToolsCount} <span className="ui-meta font-normal">{isZh ? '个原子能力' : 'tools registered'}</span>
          </div>
        </div>
      </div>
      <McpSseEndpointMetric sseUrl={sseUrl} copiedKey={copiedKey} handleCopyText={handleCopyText} isZh={isZh} />
    </div>
  );
}
