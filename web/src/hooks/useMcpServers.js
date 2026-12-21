import { useEffect, useCallback } from 'react';
import { requestJSONWith } from '../api/client';
import { requestConfirm } from '../lib/confirmBus';

const DEFAULT_NEW_SERVER = {
  id: '', name: '', description: '', category: 'dev', transport: 'stdio',
  endpoint: '', author: 'Community', version: '1.0.0', tools: '',
  prompts: '', resources: '', env_vars: '', enabled: true,
};

function splitList(raw) {
  return raw ? raw.split(/[,，\n]/).map((item) => item.trim()).filter(Boolean) : [];
}

function jsonPostOptions(body) {
  return {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

function useToggleGlobalMcp({ adminFetch, isZh, mcpSettings, setMcpSettings, setTogglingGlobal, showToast, togglingGlobal }) {
  return async () => {
    if (!adminFetch || togglingGlobal) return;
    setTogglingGlobal(true);
    const nextState = !mcpSettings.mcp_enabled;
    try {
      await requestJSONWith(adminFetch, '/api/v1/admin/mcp/toggle', jsonPostOptions({ mcp_enabled: nextState }));
      setMcpSettings((prev) => ({ ...prev, mcp_enabled: nextState }));
      showToast?.(isZh ? `MCP 协议网关服务已${nextState ? '启用' : '关闭'}` : `MCP gateway service ${nextState ? 'enabled' : 'disabled'}`, 'success');
    } catch (err) {
      showToast?.(err.message || (isZh ? '切换失败' : 'Failed to toggle service'), 'error');
    } finally {
      setTogglingGlobal(false);
    }
  };
}

function useToggleServer({ adminFetch, fetchServersAndSettings, isZh, setServers, setTogglingServer, showToast }) {
  return async (serverId, currentEnabled) => {
    if (!adminFetch) return;
    setTogglingServer((prev) => ({ ...prev, [serverId]: true }));
    try {
      await requestJSONWith(adminFetch, `/api/v1/admin/mcp/servers/${serverId}/toggle`, jsonPostOptions({ enabled: !currentEnabled }));
      setServers((prev) => prev.map((s) => (s.id === serverId ? { ...s, enabled: !currentEnabled } : s)));
      showToast?.(isZh ? `MCP 服务 [${serverId}] 已${!currentEnabled ? '开启' : '关闭'}` : `MCP service [${serverId}] ${!currentEnabled ? 'enabled' : 'disabled'}`, 'success');
      fetchServersAndSettings();
    } catch (err) {
      showToast?.(err.message || (isZh ? '切换服务状态失败' : 'Failed to toggle server state'), 'error');
    } finally {
      setTogglingServer((prev) => ({ ...prev, [serverId]: false }));
    }
  };
}

function useDeleteServer({ adminFetch, fetchServersAndSettings, isZh, setServers, showToast }) {
  return async (serverId) => {
    if (!adminFetch) return;
    const confirmed = await requestConfirm({
      title: isZh ? '移除 MCP 服务' : 'Remove MCP service',
      description: isZh ? `确定要移除自定义 MCP 服务 [${serverId}] 吗？` : `Are you sure you want to remove MCP service [${serverId}]?`,
    });
    if (!confirmed) return;
    try {
      await requestJSONWith(adminFetch, `/api/v1/admin/mcp/servers/${serverId}`, { method: 'DELETE' });
      setServers((prev) => prev.filter((s) => s.id !== serverId));
      showToast?.(isZh ? `MCP 服务 [${serverId}] 已成功移除` : `MCP service [${serverId}] removed successfully`, 'success');
      fetchServersAndSettings();
    } catch (err) {
      showToast?.(err.message || (isZh ? '删除失败' : 'Failed to delete service'), 'error');
    }
  };
}

function useCreateServer({ adminFetch, fetchServersAndSettings, isZh, newServer, savingServer, setAddServerModalOpen, setNewServer, setSavingServer, showToast }) {
  return async (e) => {
    e.preventDefault();
    if (!adminFetch || savingServer) return;
    if (!newServer.name || !newServer.endpoint) {
      showToast?.(isZh ? '请填写服务名称与 Endpoint' : 'Please fill in service name and Endpoint', 'error');
      return;
    }
    const payload = {
      ...newServer,
      tools: splitList(newServer.tools),
      prompts: splitList(newServer.prompts),
      resources: splitList(newServer.resources),
    };
    setSavingServer(true);
    try {
      await requestJSONWith(adminFetch, '/api/v1/admin/mcp/servers', jsonPostOptions(payload));
      showToast?.(isZh ? 'MCP 服务配置已保存' : 'MCP server configuration saved', 'success');
      setAddServerModalOpen(false);
      setNewServer({ ...DEFAULT_NEW_SERVER });
      fetchServersAndSettings();
    } catch (err) {
      showToast?.(err.message || (isZh ? '创建 MCP 服务失败' : 'Failed to create MCP service'), 'error');
    } finally {
      setSavingServer(false);
    }
  };
}

export default function useMcpServers(props) {
  const { adminFetch, setLoading, setMcpSettings, setServers } = props;

  const fetchServersAndSettings = useCallback(async () => {
    if (!adminFetch) return;
    setLoading(true);
    try {
      const [setResult, srvResult] = await Promise.allSettled([
        requestJSONWith(adminFetch, '/api/v1/admin/mcp/settings'),
        requestJSONWith(adminFetch, '/api/v1/admin/mcp/servers'),
      ]);
      if (setResult.status === 'fulfilled' && setResult.value?.data) setMcpSettings(setResult.value.data);
      if (srvResult.status === 'fulfilled' && srvResult.value?.data) setServers(srvResult.value.data);
      if (setResult.status === 'rejected') console.warn('Failed to load MCP settings:', setResult.reason);
      if (srvResult.status === 'rejected') console.warn('Failed to load MCP servers:', srvResult.reason);
    } finally {
      setLoading(false);
    }
  }, [adminFetch, setLoading, setMcpSettings, setServers]);

  useEffect(() => {
    fetchServersAndSettings();
  }, [fetchServersAndSettings]);

  const handleToggleGlobalMcp = useToggleGlobalMcp(props);
  const handleToggleServer = useToggleServer({ ...props, fetchServersAndSettings });
  const handleDeleteServer = useDeleteServer({ ...props, fetchServersAndSettings });
  const handleCreateServer = useCreateServer({ ...props, fetchServersAndSettings });

  return {
    fetchServersAndSettings, handleCreateServer, handleDeleteServer, handleToggleGlobalMcp, handleToggleServer,
  };
}
