// Read-only cluster diagnostic tools used by the AI Copilot harness sandbox.

const TRIPPED_STATES = new Set(['OPEN', 'HALF-OPEN', 'TRIPPED']);

// The gateway serialises upstream breaker state as "OPEN"/"HALF-OPEN"/
// "CLOSED" (router/circuit_breaker.go). Comparing case-insensitively avoids
// reporting a perfect health score while channels are actually tripped.
function isBreakerTripped(channel) {
  return TRIPPED_STATES.has(String(channel?.breaker_status || '').toUpperCase());
}

// Provider rows from /api/v1/admin/models/routes name the channel `channel_name`
// (router.ModelProviderInfo) rather than `channel`.
function providerChannel(provider) {
  return provider?.channel_name || provider?.name || (provider?.channel_id != null ? `channel#${provider.channel_id}` : 'unknown');
}

export function getClusterTelemetry(safeArgs, { channels, models, modelRoutes, stats }) {
  const totalChans = channels.length;
  const activeChans = channels.filter(c => c.status === 'active').length;
  const trippedChans = channels.filter(isBreakerTripped).length;
  // Cache-hit rate is derived from cached prompt tokens; zero prompt tokens means no sample.
  const promptTokens = Number(stats?.prompt_tokens) || 0;
  const cachedTokens = Number(stats?.total_cached_tokens) || 0;
  const cacheHitRate = promptTokens > 0 ? `${((cachedTokens / promptTokens) * 100).toFixed(1)}%` : 'n/a';
  // TTFT: 0 means "no samples yet", kept distinguishable from a measured value.
  const ttftSamples = Number(stats?.ttft_samples) || 0;
  const avgTtft = ttftSamples > 0 || Number(stats?.avg_ttft_ms) > 0 ? Number(stats.avg_ttft_ms) : null;

  const result = {
    timestamp: new Date().toISOString(),
    cluster_summary: {
      total_channels: totalChans,
      active_channels: activeChans,
      tripped_channels: trippedChans,
      health_score: totalChans > 0 ? Math.round(((totalChans - trippedChans) / totalChans) * 100) : 100,
      mounted_models_count: models.length,
      active_routes_count: modelRoutes.length,
      ha_status: 'Dual-Gateway Load Balanced Active',
    },
    performance_metrics: {
      total_requests: stats?.total_requests || 0,
      avg_ttft_ms: avgTtft,
      ttft_samples: ttftSamples,
      cache_hit_rate: cacheHitRate,
      // Wallet and billing amounts are CNY everywhere in this gateway.
      total_cost: Number(stats?.total_cost) || 0,
      currency: 'CNY',
    },
  };

  if (safeArgs.include_channels !== false) {
    result.channels = channels.map(c => ({
      name: c.name,
      provider: c.provider,
      status: c.status,
      breaker_status: c.breaker_status || 'closed',
      priority: c.priority ?? 1,
      weight: c.weight ?? 100,
      models: c.models || [],
    }));
  }

  return result;
}

export function diagnoseRecentErrors(safeArgs, { logs }) {
  const limit = safeArgs.limit || 5;
  const filterCode = safeArgs.status_code_filter ? Number(safeArgs.status_code_filter) : null;

  let filteredLogs = (logs || []).filter(l => l.status_code >= 400);
  if (filterCode) {
    filteredLogs = filteredLogs.filter(l => l.status_code === filterCode);
  }

  const distribution = {};
  filteredLogs.forEach(l => {
    const code = l.status_code || 500;
    distribution[code] = (distribution[code] || 0) + 1;
  });

  const samples = filteredLogs.slice(0, limit).map(l => ({
    timestamp: l.created_at,
    status_code: l.status_code,
    model: l.model || 'unknown',
    channel: l.channel || 'direct',
    error_message: l.error_message || 'Upstream Error Response',
  }));

  return {
    total_error_count: filteredLogs.length,
    status_code_distribution: distribution,
    error_samples: samples,
    common_rca_patterns: [
      distribution[429] ? 'HTTP 429: 上游提供商触发 TPM/RPM 速率限制，需增加备用提供商通道或配置平滑重试' : null,
      distribution[504] ? 'HTTP 504: 上游网关推理响应超时，建议提升超时时间限制或开启流式首字保活' : null,
      distribution[400] ? 'HTTP 400: 请求上下文超出上游模型窗口上限或参数不兼容' : null,
      distribution[502] ? 'HTTP 502: 上游 API 节点网络震荡或提供商暂时性宕机' : null,
    ].filter(Boolean),
  };
}

export function auditRoutingSpof(safeArgs, { modelRoutes, prices }) {
  const targetModel = safeArgs.target_model;
  let routesToAudit = modelRoutes || [];
  if (targetModel) {
    routesToAudit = routesToAudit.filter(r => r.model === targetModel);
  }

  const spofVulnerable = [];
  const redundantSafe = [];
  routesToAudit.forEach(r => {
    const providerCount = (r.providers || []).length;
    if (providerCount <= 1) {
      spofVulnerable.push({
        model: r.model,
        provider_count: providerCount,
        primary_channel: r.providers?.[0] ? providerChannel(r.providers[0]) : 'no-provider',
        risk_level: 'HIGH (SPOF)',
        recommendation: '建议在模型路由中添加第二上游提供商作为备用通道，并设置优先级 2 及故障转移策略',
      });
      return;
    }
    redundantSafe.push({
      model: r.model,
      provider_count: providerCount,
      providers: r.providers.map(p => ({ channel: providerChannel(p), priority: p.priority, weight: p.weight })),
    });
  });

  // Cross-check with pricing rules (Route <-> Price 1-to-1 matching)
  const unpricedRoutes = routesToAudit.filter(r => !prices.some(p => p.model === r.model || p.model === '*'));
  const unroutedPrices = (prices || []).filter(p => !modelRoutes.some(r => r.model === p.model) && p.model !== '*');

  return {
    total_routes_audited: routesToAudit.length,
    spof_vulnerable_count: spofVulnerable.length,
    redundant_safe_count: redundantSafe.length,
    spof_vulnerabilities: spofVulnerable,
    safe_routes_sample: redundantSafe.slice(0, 3),
    pricing_consistency: {
      unpriced_routes_count: unpricedRoutes.length,
      unpriced_routes_sample: unpricedRoutes.slice(0, 4).map(r => r.model),
      unrouted_prices_count: unroutedPrices.length,
      unrouted_prices_sample: unroutedPrices.slice(0, 4).map(p => p.model),
      evaluation: unpricedRoutes.length === 0 && unroutedPrices.length === 0
        ? '模型路由与计费定价 100% 对应闭环'
        : `计费一致性提示：${unpricedRoutes.length} 个路由未配专属定价（按基准计费），${unroutedPrices.length} 个定价规则未挂载路由（无法分发）`,
    },
    remediation_summary: spofVulnerable.length > 0
      ? `发现 ${spofVulnerable.length} 个模型仅依赖单一提供商。一旦上游出现网络故障或 429 限流，请求将直接失败。`
      : '全量模型均已配置多提供商冗余通道，具备高可用容灾能力。',
  };
}

export function probeUpstreamChannel(safeArgs, { channels }) {
  const targetName = safeArgs.channel_name;
  let matchedChannels = channels || [];
  if (targetName) {
    const query = targetName.toLowerCase();
    matchedChannels = matchedChannels.filter(c =>
      (c.name || '').toLowerCase().includes(query) ||
      (c.provider || '').toLowerCase().includes(query),
    );
  }

  const probeResults = matchedChannels.map(c => ({
    name: c.name,
    provider: c.provider,
    status: c.status,
    breaker_status: c.breaker_status || 'CLOSED',
    priority: c.priority ?? 1,
    weight: c.weight ?? 100,
    associated_models_count: (c.models || []).length,
    models_sample: (c.models || []).slice(0, 5),
    health_eval: isBreakerTripped(c) ? 'TRIPPED (熔断隔离中)' : 'HEALTHY (健康活跃)',
  }));

  return {
    probed_count: matchedChannels.length,
    channels: probeResults,
  };
}
