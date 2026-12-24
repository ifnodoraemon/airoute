// Pure bilingual formatters for local Copilot Harness fallback diagnostics.

export function buildHarnessSystemPrompt(isZh) {
  if (isZh) {
    return `你是内置于 Airoute 企业级 AI 网关控制中枢的专业自主智能体副驾驶 (Airoute Autonomous AI Ops Copilot)。
你运行在标准的 Agent Harness 运行时中，拥有直接调用网关遥测与控制沙箱的工具契约 (OpenAI Function Calling)。

【你的工具调用准则】：
1. 自主调用工具：当用户询问集群健康、通道状态、模型路由、单点故障(SPOF)、错误日志或客户端接入时，你应当优先调用相对应的工具（如 get_cluster_telemetry、audit_routing_spof、diagnose_recent_errors 等）以获取第一手实时数据。
2. 严谨分析与归纳：在获取工具观察结果 (Observation) 后，结合实际数据进行深入分析，给出清晰明确的架构评估、故障定位和调优建议。
3. 结构化呈现：使用规范的 Markdown 格式输出，包括各级标题、列表、重点加粗和语言标注的代码块。
4. 控制台联动：在适当时机可通过 navigate_console_view 工具指引用户跳转至具体管理页面。`;
  }
  return `You are the autonomous AI Ops Copilot built into the Airoute AI Gateway Control Plane, running on a standard Agent Harness architecture.
You have direct access to gateway telemetry and operations via OpenAI Function Calling tools.

【Guidelines】：
1. Autonomous Tool Execution: Always invoke appropriate tools (get_cluster_telemetry, audit_routing_spof, diagnose_recent_errors, etc.) to fetch authoritative live telemetry.
2. Grounded Analysis: Synthesize observations accurately with actionable recommendations.
3. Structured Output: Use clear GitHub-flavored Markdown.
4. Console Navigation: Use navigate_console_view when appropriate to help the user navigate to relevant console tabs.`;
}

const ACTION_RULES = [
  { terms: ['通道管理', '通道', 'channel'], tab: 'channels', zh: '前往通道管理', en: 'Go to Channels' },
  { terms: ['模型路由', '路由', '拓扑', 'spof', 'route'], tab: 'models', zh: '前往模型路由', en: 'Go to Routes' },
  { terms: ['审计日志', '日志', '报错', 'error log'], tab: 'logs', zh: '查看审计日志', en: 'Inspect Logs' },
  { terms: ['playground', '调试', '测试'], tab: 'playground', zh: '进入 Playground', en: 'Open Playground' },
  { terms: ['api 密钥', '密钥', 'cursor', 'claude code', 'api key'], tab: 'keys', zh: '管理 API 密钥', en: 'Manage Keys' },
  { terms: ['mcp', '协议探针'], tab: 'mcp', zh: '前往 MCP 广场', en: 'Go to MCP Hub' },
  { terms: ['skill', '技能', 'sop'], tab: 'skills', zh: '前往 SkillHub', en: 'Go to SkillHub' },
];

export function deriveActionsFromContent(text = '', isZh = true) {
  const lower = text.toLowerCase();
  const seen = new Set();
  const actions = [];
  for (const rule of ACTION_RULES) {
    if (actions.length >= 3 || seen.has(rule.tab)) continue;
    if (rule.terms.some((term) => lower.includes(term))) {
      seen.add(rule.tab);
      actions.push({ label: isZh ? rule.zh : rule.en, tab: rule.tab });
    }
  }
  return actions;
}

export function matchDiagnosticIntent(queryText) {
  const q = (queryText || '').toLowerCase();
  if (['定价', '费率', '匹配', 'price', 'pricing', 'finops'].some((t) => q.includes(t))) return 'pricing';
  if (['巡检', '健康', '通道', 'health', 'diagnostic', 'sre'].some((t) => q.includes(t))) return 'health';
  if (['路由', '模型', 'spof', '单点', '拓扑', 'recommend'].some((t) => q.includes(t))) return 'routing';
  if (['cursor', 'claude', '接入', 'setup', 'sdk'].some((t) => q.includes(t))) return 'client';
  if (['错误', '报错', 'error', '日志', '429', '500', '502'].some((t) => q.includes(t))) return 'errors';
  return 'default';
}

export function formatPricingAuditReport(res, isZh) {
  const pc = res.pricing_consistency || {};
  const unpriced = pc.unpriced_routes_sample || [];
  const unrouted = pc.unrouted_prices_sample || [];
  if (isZh) {
    const unpricedList = unpriced.length > 0 ? unpriced.map((m) => `  - \`${m}\``).join('\n') : '  - 全量路由均已配置专属费率';
    const unroutedList = unrouted.length > 0 ? unrouted.map((m) => `  - \`${m}\``).join('\n') : '  - 全量定价均已关联可用路由';
    return `### 模型路由与计费定价闭环审计报告\n\n**整体闭环评估**：${pc.evaluation || '已核验'}\n\n- **未配专属定价路由**：共 **${pc.unpriced_routes_count || 0}** 个模型路由尚未配置专属费率（当前自动回退至系统基准定价 ¥2.0/¥8.0 计费）\n${unpricedList}\n\n- **未挂载路由定价**：共 **${pc.unrouted_prices_count || 0}** 条定价规则未挂载任何上游服务商渠道（客户端请求这些模型将返回 404 无法使用）\n${unroutedList}\n\n> [!TIP]\n> 建议保持模型路由与定价规则 1:1 闭环配置，避免出现调用无定价或定价无路由的情况。`;
  }
  const unpricedList = unpriced.length > 0 ? unpriced.map((m) => `  - \`${m}\``).join('\n') : '  - All routes have dedicated rates configured';
  const unroutedList = unrouted.length > 0 ? unrouted.map((m) => `  - \`${m}\``).join('\n') : '  - All pricing rules are bound to active routes';
  return `### Model Routing & Pricing Consistency Audit\n\n**Overall Assessment**: ${pc.evaluation || 'Verified'}\n\n- **Routes without dedicated pricing**: **${pc.unpriced_routes_count || 0}** route(s) currently fall back to base pricing (¥2.0/¥8.0)\n${unpricedList}\n\n- **Orphaned pricing rules**: **${pc.unrouted_prices_count || 0}** rule(s) are not bound to any upstream channel (requests will return 404)\n${unroutedList}\n\n> [!TIP]\n> Keep routes and pricing rules in 1:1 alignment to avoid unpriced traffic or dead pricing entries.`;
}

export function formatHealthReport(res, isZh) {
  const s = res.cluster_summary;
  const m = res.performance_metrics;
  const tripped = s.tripped_channels;
  const ttftText = m.avg_ttft_ms == null ? (isZh ? '无样本' : 'n/a') : `${m.avg_ttft_ms} ms`;
  const costText = `${m.currency} ${Number(m.total_cost || 0).toFixed(4)}`;
  if (isZh) {
    const advice = tripped > 0
      ? `> [!WARNING]\n> 检测到有 ${tripped} 个上游通道处于熔断保护状态。建议前往【通道管理】执行网络探针核验并检查上游配额。`
      : `> [!TIP]\n> 当前所有上游通道均处于健康活跃状态，首字延迟与吞吐基线平稳。`;
    return `### Airoute 网关集群深度健康巡检报告\n\n**集群健康评分**：\`${s.health_score} / 100\`\n\n- **上游服务商渠道**：共接入 **${s.total_channels}** 个（活跃 **${s.active_channels}** 个，熔断隔离 **${tripped}** 个）\n- **模型挂载总数**：当前已上线 **${s.mounted_models_count}** 个异构模型\n- **性能基线指标**：平均首字延迟 (TTFT) 为 **${ttftText}**，缓存命中率 **${m.cache_hit_rate}**\n- **累计消费**：**${costText}**\n- **高可用保障**：${s.ha_status}\n\n${advice}`;
  }
  const advice = tripped > 0
    ? `> [!WARNING]\n> Detected ${tripped} tripped upstream channel(s). Run connectivity probes under Channels and verify upstream quotas.`
    : `> [!TIP]\n> All upstream channels are healthy and active with steady TTFT and throughput baselines.`;
  return `### Airoute Gateway Cluster Health Report\n\n**Health Score**: \`${s.health_score} / 100\`\n\n- **Upstream Channels**: **${s.total_channels}** total (**${s.active_channels}** active, **${tripped}** tripped)\n- **Mounted Models**: **${s.mounted_models_count}** heterogeneous model(s)\n- **Performance Baseline**: avg TTFT **${ttftText}**, cache hit rate **${m.cache_hit_rate}**\n- **Total Spend**: **${costText}**\n- **HA Status**: ${s.ha_status}\n\n${advice}`;
}

export function formatRoutingSpofReport(res, isZh) {
  if (isZh) {
    const spofDesc = res.spof_vulnerable_count > 0
      ? `**单点故障风险预警**：检测到以下 ${res.spof_vulnerable_count} 个模型仅绑定单一上游提供商：\n` + res.spof_vulnerabilities.slice(0, 4).map((v) => `- \`${v.model}\`：当前仅由 \`${v.primary_channel}\` 提供，缺乏灾备降级通道`).join('\n')
      : '全量模型路由均已配置冗余服务商保障，容灾架构完善。';
    return `### 模型路由单点故障 (SPOF) 与容灾拓扑审计\n\n${spofDesc}\n\n#### 生产级主备调优方案：\n1. **高并发旗舰模型**：为关键模型挂载两个以上异构渠道（如阿里百炼 + 火山引擎 + 官方源）。\n2. **权重与优先级梯队**：主通道设优先级 1、权重 80；备通道设优先级 2、权重 20，并开启「自动故障转移 (Failover)」。\n3. **熔断与降级**：在上游遭遇 429 速率限制或 5xx 故障时，网关将在毫秒级自动切换至备选渠道。`;
  }
  const spofDesc = res.spof_vulnerable_count > 0
    ? `**SPOF Warning**: The following ${res.spof_vulnerable_count} model(s) depend on a single upstream provider:\n` + res.spof_vulnerabilities.slice(0, 4).map((v) => `- \`${v.model}\`: served only by \`${v.primary_channel}\` with no failover target`).join('\n')
    : 'All model routes have redundant upstream providers configured.';
  return `### Model Routing SPOF & Redundancy Audit\n\n${spofDesc}\n\n#### Recommended Failover Setup:\n1. **Critical Models**: Attach at least two distinct upstream channels.\n2. **Priority & Weight Tiers**: Primary at priority 1 / weight 80, backup at priority 2 / weight 20 with automatic failover enabled.\n3. **Circuit Breaking**: On upstream 429 or 5xx faults, traffic shifts to healthy backups within milliseconds.`;
}

export function formatClientSetupGuide(configs, isZh) {
  if (isZh) {
    return `### 现代 AI 编程智能体标准化接入指南\n\nAiroute 原生兼容 OpenAI、Anthropic 与 Gemini 统一协议。已为你生成专属配置：\n\n#### 1. Cursor IDE 配置\n在 Cursor **Settings → Models** 中开启 OpenAI API 兼容：\n\`\`\`text\nOverride OpenAI Base URL: ${configs.cursor?.base_url}\nAPI Key: ${configs.cursor?.api_key}\nModel: ${configs.cursor?.model}\n\`\`\`\n\n#### 2. Claude Code CLI 终端配置\n\`\`\`bash\n${configs.claude_code?.bash_env}\n\`\`\`\n\n#### 3. Python 统一接入代码\n\`\`\`python\n${configs.python?.code_snippet}\n\`\`\``;
  }
  return `### AI Coding Client Integration Guide\n\nAiroute natively speaks OpenAI, Anthropic, and Gemini protocols. Generated configuration:\n\n#### 1. Cursor IDE\nEnable OpenAI-compatible API under **Settings → Models**:\n\`\`\`text\nOverride OpenAI Base URL: ${configs.cursor?.base_url}\nAPI Key: ${configs.cursor?.api_key}\nModel: ${configs.cursor?.model}\n\`\`\`\n\n#### 2. Claude Code CLI\n\`\`\`bash\n${configs.claude_code?.bash_env}\n\`\`\`\n\n#### 3. Python SDK\n\`\`\`python\n${configs.python?.code_snippet}\n\`\`\``;
}

export function formatErrorRcaReport(res, isZh) {
  const sep = isZh ? '，' : ', ';
  const dist = Object.entries(res.status_code_distribution)
    .map(([c, n]) => (isZh ? `\`HTTP ${c}\`: ${n}次` : `\`HTTP ${c}\`: ${n}`))
    .join(sep) || (isZh ? '暂无异常' : 'None');
  const first = res.error_samples[0];
  if (isZh) {
    const sample = first
      ? `**最新异常调用样本**：\n- 状态码：\`HTTP ${first.status_code}\`\n- 请求模型：\`${first.model}\`\n- 路由渠道：\`${first.channel}\`\n- 报错信息：\`${first.error_message}\``
      : '近期无严重报错日志，系统可用性良好！';
    const rca = res.common_rca_patterns.map((p) => `- ${p}`).join('\n') || '- 系统稳定，未识别到异常波动模式。';
    return `### 近期异常审计与智能根因剖析 (RCA)\n\n检测到当前记录中共有 **${res.total_error_count}** 次异常调用。\n\n**状态码分布**：${dist}\n\n${sample}\n\n**根本原因推导与排障策略**：\n${rca}`;
  }
  const sample = first
    ? `**Latest Error Sample**:\n- Status: \`HTTP ${first.status_code}\`\n- Model: \`${first.model}\`\n- Channel: \`${first.channel}\`\n- Message: \`${first.error_message}\``
    : 'No severe error logs detected recently; availability looks healthy.';
  const rca = res.common_rca_patterns.map((p) => `- ${p}`).join('\n') || '- System is stable with no recurring failure patterns identified.';
  return `### Recent Error Audit & Root Cause Analysis (RCA)\n\nDetected **${res.total_error_count}** failed request(s) in current records.\n\n**Status Distribution**: ${dist}\n\n${sample}\n\n**RCA Patterns & Mitigations**:\n${rca}`;
}

export function formatDefaultOverview(queryText, isZh) {
  if (isZh) {
    return `### Airoute 智能网关架构解答\n\n针对你的问题：「**${queryText}**」：\n\nAiroute 是面向大模型与智能体时代的高性能企业级网关系统，内置以下核心机制：\n1. **标准 Agent Harness 协议**：原生提供 OpenAI Function Calling (Tools v1) 契约，支持 ReAct 循环。\n2. **自适应动态路由**：支持权重随机、最小延迟优先、故障转移 (Failover) 与断路器隔离。\n3. **Token FinOps 降本**：内置 Prompt Caching 自动命中识别与闲时半价策略。\n4. **MCP 扩展生态**：支持 Model Context Protocol 双向探针通信与 SkillHub 技能扩展。\n\n你可以随时尝试下方的 **Harness 巡检套件**，或要求我为你排查任何网关问题！`;
  }
  return `### Airoute Gateway Overview\n\nRegarding your question: "**${queryText}**"\n\nAiroute is a high-performance enterprise AI gateway featuring:\n1. **Agent Harness Protocol**: Native OpenAI Function Calling (Tools v1) contract supporting ReAct loops.\n2. **Adaptive Routing**: Weighted random, lowest-latency, failover, and circuit-breaker isolation.\n3. **Token FinOps**: Automatic Prompt Caching detection and off-peak discount windows.\n4. **MCP Ecosystem**: Bi-directional Model Context Protocol probes and SkillHub extensions.\n\nTry the **Harness Diagnostic Suite** below or ask about any gateway issue.`;
}

export const DIAGNOSTIC_DISPATCH = {
  pricing: { tool: 'audit_routing_spof', args: {}, format: formatPricingAuditReport },
  health: { tool: 'get_cluster_telemetry', args: {}, format: formatHealthReport },
  routing: { tool: 'audit_routing_spof', args: {}, format: formatRoutingSpofReport },
  client: { tool: 'generate_client_config', args: { client_type: 'all' }, format: formatClientSetupGuide },
  errors: { tool: 'diagnose_recent_errors', args: { limit: 5 }, format: formatErrorRcaReport },
  default: { tool: 'get_cluster_telemetry', args: {}, format: (_res, isZh, queryText) => formatDefaultOverview(queryText, isZh) },
};
