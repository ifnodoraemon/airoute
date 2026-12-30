import { Server, Globe, Terminal, Trash2, Pencil, Layers, Database, Code2, Sparkles, Radio } from 'lucide-react';

function McpServerIcon({ category }) {
  if (category === 'ops') return <Server className="w-5 h-5" />;
  if (category === 'dev') return <Code2 className="w-5 h-5" />;
  if (category === 'search') return <Globe className="w-5 h-5" />;
  if (category === 'db') return <Database className="w-5 h-5" />;
  if (category === 'ai') return <Sparkles className="w-5 h-5" />;
  return <Layers className="w-5 h-5" />;
}

function McpServerCardHeader({ server, isToggling, handleToggleServer, isZh }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${server.id === 'airoute-gateway' ? 'bg-brand-selected text-brand-active border border-brand/25' : 'bg-subtle text-secondary border border-light'}`}>
          <McpServerIcon category={server.category} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-primary truncate">{server.name}</h3>
            <span className={`px-2 py-0.5 text-[10px] font-mono font-semibold rounded-md shrink-0 ${server.transport === 'sse' ? 'bg-brand-selected text-brand-active' : 'bg-subtle text-secondary'}`}>
              {server.transport.toUpperCase()}
            </span>
          </div>
          <div className="ui-meta font-mono truncate mt-0.5">{server.id}</div>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!!server.enabled}
        aria-label={server.name}
        onClick={() => handleToggleServer(server.id, server.enabled)}
        disabled={isToggling}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${server.enabled ? 'bg-brand' : 'bg-light'}`}
        title={server.enabled ? (isZh ? '点击停用' : 'Click to disable') : (isZh ? '点击启用' : 'Click to enable')}
      >
        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${server.enabled ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </div>
  );
}

function McpServerCardFooter({
  server, isCustom, isZh, handleOpenProbe, handleDeleteServer, setEditingServerId, setNewServer,
  setAddServerModalOpen, setSelectedServerForConfig, setConfigModalOpen,
}) {
  const handleEdit = () => {
    setEditingServerId(server.id);
    setNewServer({
      ...server, tools: (server.tools || []).join(', '), prompts: (server.prompts || []).join(', '),
      resources: (server.resources || []).join(', '), env_vars: server.env_vars || '',
    });
    setAddServerModalOpen(true);
  };
  return (
    <div className="pt-3 border-t border-light flex items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => handleOpenProbe(server)} className="ui-btn-ghost ui-btn-sm">
          <Radio className="w-3.5 h-3.5" />
          {isZh ? '调试探针' : 'Probe'}
        </button>
        {server.id !== 'airoute-gateway' && (
          <button type="button" className="ui-btn-secondary ui-btn-sm" title={isZh ? '编辑服务' : 'Edit server'} onClick={handleEdit}>
            <Pencil className="w-3 h-3" />{isZh ? '编辑' : 'Edit'}
          </button>
        )}
        <button
          type="button"
          onClick={() => { setSelectedServerForConfig(server); setConfigModalOpen(true); }}
          className="ui-btn-secondary ui-btn-sm"
        >
          <Terminal className="w-3 h-3" />
          {isZh ? '配置' : 'Config'}
        </button>
      </div>
      {isCustom && (
        <button
          type="button" onClick={() => handleDeleteServer(server.id)}
          className="ui-icon-btn hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          title={isZh ? '移除自定义 MCP 服务' : 'Remove custom MCP server'}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function McpServerCard({ server, isToggling, isZh, handlers }) {
  const isCustom = server.id !== 'airoute-gateway';
  return (
    <div className={`ui-card flex flex-col justify-between p-5 transition-colors ${server.enabled ? 'hover:border-brand/30' : 'bg-subtle/40 opacity-75'}`}>
      <div>
        <McpServerCardHeader server={server} isToggling={isToggling} handleToggleServer={handlers.handleToggleServer} isZh={isZh} />
        <p className="text-xs text-secondary leading-relaxed line-clamp-2 mb-3.5 min-h-[38px]">{server.description}</p>
        {server.tools && server.tools.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mb-4 text-xs">
            <span className="ui-meta">{isZh ? '能力:' : 'Tools:'}</span>
            {server.tools.slice(0, 3).map((t) => (
              <span key={t} className="px-2 py-0.5 font-mono text-[11px] bg-subtle text-primary rounded-md border border-light">{t}</span>
            ))}
            {server.tools.length > 3 && <span className="ui-meta">+{server.tools.length - 3}</span>}
          </div>
        )}
      </div>
      <McpServerCardFooter server={server} isCustom={isCustom} isZh={isZh} {...handlers} />
    </div>
  );
}

export default function McpServerCards({
  filteredServers, handleDeleteServer, handleOpenProbe, handleToggleServer, isZh, setAddServerModalOpen,
  setConfigModalOpen, setEditingServerId, setNewServer, setSelectedServerForConfig, togglingServer,
}) {
  const handlers = {
    handleDeleteServer, handleOpenProbe, handleToggleServer, setAddServerModalOpen,
    setConfigModalOpen, setEditingServerId, setNewServer, setSelectedServerForConfig,
  };
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
      {filteredServers.map((server) => (
        <McpServerCard key={server.id} server={server} isToggling={!!togglingServer[server.id]} isZh={isZh} handlers={handlers} />
      ))}
    </div>
  );
}
