import { Cpu, Server, Globe, Check, Copy, Layers } from 'lucide-react';

function McpMetricCell({ icon: Icon, label, children }) {
  return (
    <div className="flex items-center gap-3.5 p-4 min-w-0">
      <div className="w-9 h-9 rounded-lg bg-subtle text-secondary border border-light flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="ui-meta font-medium">{label}</div>
        <div className="mt-0.5 flex items-center gap-2 min-w-0">{children}</div>
      </div>
    </div>
  );
}

function McpMasterSwitch({ mcpSettings, handleToggleGlobalMcp, togglingGlobal, isZh }) {
  return (
    <>
      <button
        type="button"
        role="switch"
        aria-checked={!!mcpSettings.mcp_enabled}
        aria-label={isZh ? 'MCP 协议总闸' : 'MCP master switch'}
        onClick={handleToggleGlobalMcp}
        disabled={togglingGlobal}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${mcpSettings.mcp_enabled ? 'bg-brand' : 'bg-light'}`}
        title={mcpSettings.mcp_enabled ? (isZh ? '点击关闭 MCP' : 'Click to disable MCP') : (isZh ? '点击开启 MCP' : 'Click to enable MCP')}
      >
        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${mcpSettings.mcp_enabled ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
      <span className={`text-xs font-semibold ${mcpSettings.mcp_enabled ? 'text-brand-active' : 'text-secondary'}`}>
        {mcpSettings.mcp_enabled ? (isZh ? '已激活运行' : 'Active') : (isZh ? '已全局停用' : 'Disabled')}
      </span>
    </>
  );
}

export default function McpMetrics({
  copiedKey, handleCopyText, handleToggleGlobalMcp, isZh, mcpSettings, onlineServersCount, servers, sseUrl,
  togglingGlobal, totalToolsCount,
}) {
  return (
    <section className="ui-card grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-light overflow-hidden">
      <McpMetricCell icon={Cpu} label={isZh ? '协议总闸' : 'Master Switch'}>
        <McpMasterSwitch
          mcpSettings={mcpSettings} handleToggleGlobalMcp={handleToggleGlobalMcp}
          togglingGlobal={togglingGlobal} isZh={isZh}
        />
      </McpMetricCell>
      <McpMetricCell icon={Server} label={isZh ? '已启用 MCP 服务' : 'Enabled Servers'}>
        <span className="text-base font-semibold font-mono tabular-nums text-primary">
          {onlineServersCount}
        </span>
        <span className="ui-meta">/ {servers.length} {isZh ? '已配置' : 'configured'}</span>
      </McpMetricCell>
      <McpMetricCell icon={Layers} label={isZh ? '聚合工具总数' : 'Mounted Tools'}>
        <span className="text-base font-semibold font-mono tabular-nums text-primary">{totalToolsCount}</span>
        <span className="ui-meta">{isZh ? '个原子能力' : 'tools'}</span>
      </McpMetricCell>
      <McpMetricCell icon={Globe} label={isZh ? '统一 SSE 端点' : 'SSE Endpoint'}>
        <code className="px-2 py-0.5 rounded-md font-mono text-xs bg-subtle text-primary border border-light truncate">/mcp/sse</code>
        <button
          type="button"
          onClick={() => handleCopyText(sseUrl, 'sse-endpoint')}
          className="p-1 text-secondary hover:text-brand-active transition-colors rounded shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
          title={isZh ? '复制完整端点 URL' : 'Copy Full Endpoint URL'}
        >
          {copiedKey === 'sse-endpoint' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      </McpMetricCell>
    </section>
  );
}
