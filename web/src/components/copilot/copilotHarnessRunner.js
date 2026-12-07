// Harness tool execution sandbox and console action helpers for AI Copilot.

import { API_KEY_PLACEHOLDER } from '../../lib/apiKey';
import {
  getClusterTelemetry,
  diagnoseRecentErrors,
  auditRoutingSpof,
  probeUpstreamChannel,
} from './copilotHarnessDiagnostics';

function parseToolArgs(args) {
  if (typeof args === 'string') {
    try {
      return JSON.parse(args || '{}');
    } catch {
      return {};
    }
  }
  if (args && typeof args === 'object') {
    return args;
  }
  return {};
}

function navigateConsoleView(safeArgs, { setCurrentTab, setViewMode, showToast, isZh }) {
  const targetTab = safeArgs.target_tab;
  const reason = safeArgs.reason || 'AI 智能副驾驶推荐视图导航';

  if (setCurrentTab && targetTab) {
    setCurrentTab(targetTab);
    if (setViewMode) setViewMode('console');
    if (showToast) {
      showToast(isZh ? `已为你切换至【${targetTab}】模块` : `Navigated to [${targetTab}]`, 'info');
    }
  }

  return {
    navigated_to: targetTab,
    reason,
    status: 'active',
  };
}

function generateClientConfig(safeArgs, { models, origin, baseUrl }) {
  const clientType = safeArgs.client_type || 'all';
  // Key rows only carry a public key ID (credentials are stored as digests),
  // so generated snippets use an explicit placeholder instead of a key ID.
  const snippetKey = API_KEY_PLACEHOLDER;
  const modelName = safeArgs.preferred_model || models[0] || 'deepseek-v4-flash';
  const configs = {};

  if (clientType === 'cursor' || clientType === 'all') {
    configs.cursor = {
      base_url: baseUrl,
      api_key: snippetKey,
      model: modelName,
      instruction: '在 Cursor Settings -> Models 中添加或覆盖 OpenAI Base URL',
    };
  }

  if (clientType === 'claude_code' || clientType === 'all') {
    configs.claude_code = {
      bash_env: `export ANTHROPIC_BASE_URL="${origin}"\nexport ANTHROPIC_API_KEY="${snippetKey}"\nclaude`,
      instruction: '在终端中配置环境变量后直接运行 claude 命令行',
    };
  }

  if (clientType === 'python' || clientType === 'all') {
    configs.python = {
      code_snippet: `from openai import OpenAI\n\nclient = OpenAI(\n    base_url="${baseUrl}",\n    api_key="${snippetKey}"\n)\n\nresponse = client.chat.completions.create(\n    model="${modelName}",\n    messages=[{"role": "user", "content": "Hello Airoute!"}],\n    stream=True\n)\nfor chunk in response:\n    print(chunk.choices[0].delta.content or "", end="", flush=True)`,
    };
  }

  if (clientType === 'curl' || clientType === 'all') {
    configs.curl = {
      command: `curl -X POST "${baseUrl}/chat/completions" \\\n  -H "Authorization: Bearer ${snippetKey}" \\\n  -H "Content-Type: application/json" \\\n  -d '{\n    "model": "${modelName}",\n    "messages": [{"role": "user", "content": "Ping"}],\n    "stream": false\n  }'`,
    };
  }

  return configs;
}

const TOOL_HANDLERS = {
  get_cluster_telemetry: getClusterTelemetry,
  diagnose_recent_errors: diagnoseRecentErrors,
  audit_routing_spof: auditRoutingSpof,
  probe_upstream_channel: probeUpstreamChannel,
  navigate_console_view: navigateConsoleView,
  generate_client_config: generateClientConfig,
};

export async function executeHarnessTool(toolName, args = {}, context = {}) {
  const startTime = performance.now();
  const {
    channels = [],
    models = [],
    modelRoutes = [],
    logs = [],
    stats = {},
    prices = [],
    origin = window.location.origin,
    baseUrl = `${window.location.origin}/v1`,
    setCurrentTab,
    setViewMode,
    showToast,
    isZh = true,
  } = context;

  const safeArgs = parseToolArgs(args);

  try {
    if (!Object.prototype.hasOwnProperty.call(TOOL_HANDLERS, toolName)) {
      throw new Error(`未知工具指令: ${toolName}`);
    }
    const result = TOOL_HANDLERS[toolName](safeArgs, {
      channels, models, modelRoutes, logs, stats, prices,
      origin, baseUrl, setCurrentTab, setViewMode, showToast, isZh,
    });
    return {
      status: 'success',
      tool: toolName,
      args: safeArgs,
      duration_ms: Math.round(performance.now() - startTime),
      result,
    };
  } catch (err) {
    return {
      status: 'error',
      tool: toolName,
      args: safeArgs,
      duration_ms: Math.round(performance.now() - startTime),
      error: err.message || String(err),
    };
  }
}
