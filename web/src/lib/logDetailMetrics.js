// Derived metrics, billing formula formatting, and heuristic remediation hints
// for LogDetailModal.

export function buildCurlExample(log, origin) {
  const model = log?.model || 'gpt-4o';
  const key = 'YOUR_API_KEY';
  return `curl -X POST "${origin}/v1/chat/completions" \\
  -H "Authorization: Bearer ${key}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [
      {"role": "user", "content": "Ping test diagnostic"}
    ],
    "stream": true
  }'`;
}

export function computeLogWaterfall(log) {
  if (!log) return null;
  const dur = log.duration_ms || 0;
  const ttft = log.ttft_ms || 0;
  const gen = dur > ttft && ttft > 0 ? dur - ttft : (dur > 0 ? dur : 0);
  const ttftPct = dur > 0 ? Math.min(100, Math.round((ttft / dur) * 100)) : 0;
  const genPct = dur > 0 ? Math.max(0, 100 - ttftPct) : 0;

  let tps = null;
  if (log.completion_tokens && log.completion_tokens > 0 && gen > 0) {
    tps = ((log.completion_tokens * 1000) / gen).toFixed(1);
  }
  return { dur, ttft, gen, ttftPct, genPct, tps };
}

export function deriveChannelRoute(log) {
  // New records store the terminal channel separately; splitting the legacy
  // trail keeps details readable while an older response is in memory.
  const channelChain = String(log?.channel_trail || log?.channel || '')
    .split('→')
    .map((name) => name.trim())
    .filter(Boolean);
  const finalChannel = String(log?.channel || '').includes('→')
    ? channelChain.at(-1)
    : log?.channel;
  const changedChannel = new Set(channelChain).size > 1;
  return { channelChain, finalChannel, changedChannel };
}

export function computeTokenBreakdown(log) {
  const promptTokens = log?.prompt_tokens || 0;
  const completionTokens = log?.completion_tokens || 0;
  const cachedTokens = log?.cached_tokens || 0;
  const cacheWriteTokens = log?.cache_creation_tokens || 0;
  // prompt_tokens includes tokens written to the prompt cache, so genuinely
  // uncached input subtracts both cached reads and cache-creation writes.
  const uncachedPrompt = Math.max(0, promptTokens - cachedTokens - cacheWriteTokens);
  return { promptTokens, completionTokens, cachedTokens, cacheWriteTokens, uncachedPrompt };
}

export function buildBillingFormula(log, isZh) {
  const matchedPrice = log?.pricing_snapshot;
  if (!matchedPrice) return null;

  const pTokens = log.prompt_tokens || 0;
  const cTokens = log.completion_tokens || 0;
  const cachedTokens = Math.min(pTokens, log.cached_tokens || 0);
  const cacheWriteTokens = Math.min(pTokens - cachedTokens, log.cache_creation_tokens || 0);
  const uncachedPrompt = Math.max(0, pTokens - cachedTokens - cacheWriteTokens);

  const pPrice = matchedPrice.prompt_price ?? 0;
  const cPrice = matchedPrice.completion_price ?? 0;
  const cachePrice = matchedPrice.cache_read_price ?? 0;
  // Cache writes carry their own rate in UsagePricingSnapshot.cache_write_price.
  const cacheWritePrice = matchedPrice.cache_write_price ?? 0;
  const fixedPrice = matchedPrice.fixed_price ?? 0;

  const parts = [];
  if (cachedTokens > 0 || cacheWriteTokens > 0) {
    parts.push(`${isZh ? '未缓存' : 'Uncached'} ${uncachedPrompt.toLocaleString()} × ¥${pPrice}/1M`);
    if (cachedTokens > 0) {
      parts.push(`${isZh ? '缓存命中' : 'Cache read'} ${cachedTokens.toLocaleString()} × ¥${cachePrice}/1M`);
    }
    if (cacheWriteTokens > 0) {
      parts.push(`${isZh ? '缓存写入' : 'Cache write'} ${cacheWriteTokens.toLocaleString()} × ¥${cacheWritePrice}/1M`);
    }
  } else {
    parts.push(`${isZh ? '输入' : 'Prompt'} ${pTokens.toLocaleString()} × ¥${pPrice}/1M`);
  }
  parts.push(`${isZh ? '输出' : 'Completion'} ${cTokens.toLocaleString()} × ¥${cPrice}/1M`);
  if (fixedPrice > 0) {
    parts.push(`${isZh ? '固定' : 'Fixed'} ¥${fixedPrice} × ${matchedPrice.billable_units || 1}`);
  }

  const offPeakLabel = log.is_off_peak
    ? (isZh
      ? `闲时 ${Math.round((log.off_peak_discount || 0.5) * 10)}折`
      : `Off-peak ${Math.round((1 - (log.off_peak_discount || 0.5)) * 100)}% off`)
    : '';

  return {
    formulaBase: parts.join(' + '),
    groupMultiplier: matchedPrice.group_multiplier ?? 1,
    offPeakLabel,
    formattedCost: (log.cost || 0).toFixed(4),
  };
}

function buildSuccessRca(log, isZh) {
  const isFast = log.ttft_ms && log.ttft_ms < 400;
  const isCached = log.cached_tokens > 0;
  return {
    type: 'success',
    badge: isZh ? '链路能效: 极佳' : 'Optimal Performance',
    title: isZh ? 'AI 链路与能效分析' : 'AI Latency & FinOps Audit',
    summary: isZh
      ? `该请求执行顺畅，${isFast ? `首字延迟 (TTFT) 仅 ${log.ttft_ms}ms (超越 P90 表现)` : `总耗时 ${log.duration_ms}ms`}。${isCached ? `成功命中 Prompt Cache，节约 ${log.cached_tokens} Tokens 传输开销。` : '若此类请求具备固定系统前缀，建议启用 Prompt Caching 进一步降低输入成本与推理延迟。'}`
      : `Execution optimal. ${isFast ? `TTFT is ${log.ttft_ms}ms (better than P90)` : `Duration: ${log.duration_ms}ms`}. ${isCached ? `Prompt cache hit saved ${log.cached_tokens} tokens.` : 'Consider prompt caching for static system prompts to reduce cost and latency.'}`,
    actionLabel: isZh ? '在 Playground 演练' : 'Test in Playground',
    actionTab: 'playground',
  };
}

function buildClientClosedRca(log, isZh) {
  const hasBilledOutput = (log.completion_tokens || 0) > 0;
  // `estimated` means the provider never reported usage before the client left
  // and the count is a local approximation, not confirmed consumption.
  const estimatedUsage = log.usage_source === 'estimated';
  const usageCopy = !hasBilledOutput
    ? ''
    : estimatedUsage
      ? isZh
        ? `本次记录有 ${log.completion_tokens} 个输出 Token（上游未回报用量，此处为本地估算），已按估算用量计费，并非上游故障。`
        : ` This record has ${log.completion_tokens} output tokens, estimated locally because the provider did not report usage before the client left; the estimated usage was billed and this is not an upstream failure.`
      : isZh
        ? `本次记录仍有 ${log.completion_tokens} 个输出 Token，说明上游已完成生成，用量已按实际消耗计费，并非上游故障。`
        : ` This record still has ${log.completion_tokens} output tokens, so the provider had already finished generating and the usage was billed — it is not an upstream failure.`;

  // Intentionally omit actionLabel/actionTab so operators are not directed to
  // shift upstream channel weights for a caller-side disconnect.
  return {
    type: 'warning',
    badge: isZh ? '499 客户端断开' : '499 Client Closed',
    title: isZh
      ? '本次请求由客户端提前断开（网关合成状态码，非上游返回）'
      : 'Request aborted by the client (gateway-synthesized status, not an upstream response)',
    summary: isZh
      ? `499 是网关检测到下游连接已关闭后写入的合成状态码，上游服务商不会返回该状态码。${usageCopy}排查方向应在调用方一侧：HTTP 客户端超时（例如 120s 请求超时）、反向代理 / LB 空闲超时、网络中断或客户端主动取消。无需切换渠道权重，也无需按上游故障处理。`
      : `499 is synthesized by the gateway when it detects the downstream connection was closed; an upstream provider never returns this status.${usageCopy} Investigate the caller side: HTTP client timeout (e.g. a 120s request timeout), reverse proxy / LB idle timeout, network drop, or a client-side cancel. No channel-weight failover is needed.`,
  };
}

function matchQuotaInputOrAuthRca(log, code, errStr, isZh) {
  if (code === 429 || errStr.includes('rate limit') || errStr.includes('tpm') || errStr.includes('rpm') || errStr.includes('quota')) {
    return {
      type: 'warning',
      badge: '429 Rate Limit',
      title: isZh ? '可能原因: 上游限流 (TPM/RPM)' : 'Likely Cause: Upstream Rate Limit (TPM/RPM)',
      summary: isZh
        ? `上游渠道 [${log.channel || '默认'}] 的请求频率或单分钟 Token 消耗达到限额。建议在【模型路由】中为模型 [${log.model}] 挂载第二家服务商作为降级容灾渠道，或在【通道管理】中增加备用 Key 轮询。`
        : `Upstream channel [${log.channel || 'Default'}] hit rate limits. Recommended action: configure a secondary fallback provider for [${log.model}] in Model Routes, or add backup keys in Channels.`,
      actionLabel: isZh ? '前往【模型路由】配置备用降级' : 'Configure Failover Route',
      actionTab: 'models',
    };
  }
  if (code === 400 || errStr.includes('context') || errStr.includes('maximum context length') || errStr.includes('tokens')) {
    return {
      type: 'error',
      badge: 'Context / Parameter',
      title: isZh ? '可能原因: 上下文超限或参数不兼容' : 'Likely Cause: Context Overflow or Parameter Mismatch',
      summary: isZh
        ? `传入 Prompt 超过模型 [${log.model}] 的最大 Token 窗口，或携带了模型不支持的参数。建议开启 Prompt 压缩截断，或将路由升级为 128k/1M 上下文长文本模型。`
        : `Prompt tokens exceed the maximum context window of [${log.model}], or unsupported parameters were sent. Truncate conversation history or route to a long-context model.`,
      actionLabel: isZh ? '前往【模型路由】核查映射' : 'Review Model Routes',
      actionTab: 'models',
    };
  }
  if (code === 401 || code === 403 || errStr.includes('auth') || errStr.includes('key') || errStr.includes('permission')) {
    return {
      type: 'error',
      badge: 'Auth Failure',
      title: isZh ? '可能原因: 上游凭证失效或权限拒绝' : 'Likely Cause: Upstream Credential Invalid / Unauthorized',
      summary: isZh
        ? `上游通道 [${log.channel || '渠道'}] 绑定的 API 密钥已失效、服务商余额欠费或账号被封禁。请前往【通道管理】更新密钥并执行连通性探测。`
        : `The API key for upstream channel [${log.channel || 'Channel'}] is invalid, expired, or out of balance. Update upstream API key in Channels and re-probe.`,
      actionLabel: isZh ? '前往【通道管理】更新密钥' : 'Update Channel Key',
      actionTab: 'channels',
    };
  }
  return null;
}

function matchRouteOrTimeoutRca(log, code, errStr, isZh) {
  if (code === 404 || errStr.includes('not found') || errStr.includes('no route') || errStr.includes('model not found')) {
    return {
      type: 'error',
      badge: '404 Route / Model Missing',
      title: isZh ? '可能原因: 模型路由未配置或上游模型不存在' : 'Likely Cause: Model Route Missing or Upstream Model 404',
      summary: isZh
        ? `客户端请求的模型 [${log.model}] 在网关中没有可用的健康通道映射，或上游渠道返回 404。请在【模型路由】中核查该模型的分流配置与健康通道。`
        : `Requested model [${log.model}] has no active route or upstream returned 404. Check Model Routes for channel bindings.`,
      actionLabel: isZh ? '前往【模型路由】核查映射' : 'Review Model Routes',
      actionTab: 'models',
    };
  }
  if (code === 502 || code === 504 || code === 503 || errStr.includes('timeout') || errStr.includes('deadline')) {
    return {
      type: 'error',
      badge: 'Upstream Timeout',
      title: isZh ? '可能原因: 上游超时或网络不可达' : 'Likely Cause: Upstream Timeout or Network Unreachable',
      summary: isZh
        ? `网关向上游发起推理请求时超时。若该模型为复杂思维链推理（如 DeepSeek-R1 / o1），建议在【通道管理】中延长超时时间至 90s~120s，并开启断路器保护。`
        : `Upstream request timed out. For deep reasoning models, increase channel timeout to 90s-120s in Channel settings and keep circuit breaker enabled.`,
      actionLabel: isZh ? '前往【通道管理】调整超时' : 'Adjust Timeout in Channels',
      actionTab: 'channels',
    };
  }
  return {
    type: 'error',
    badge: `HTTP ${code}`,
    title: isZh ? '可能原因: 上游返回异常状态' : 'Likely Cause: Upstream Returned an Error Status',
    summary: isZh
      ? `上游服务商返回非预期状态码。已触发链路追踪 Trace ID，建议检查上游日志或在模型路由中将权重调度转移至其他稳定渠道。`
      : `Unexpected response from upstream provider. Shift traffic weight to other active channels in Model Routes.`,
    actionLabel: isZh ? '检查通道服务状态' : 'Inspect Channels',
    actionTab: 'channels',
  };
}

function buildUpstreamErrorRca(log, code, errStr, isZh) {
  return (
    matchQuotaInputOrAuthRca(log, code, errStr, isZh) ||
    matchRouteOrTimeoutRca(log, code, errStr, isZh)
  );
}

// Heuristic remediation hint derived only from HTTP status and captured error
// text. Presented as a possible cause alongside the authoritative upstream text.
export function deriveLogRca(log, isZh) {
  if (!log) return null;
  const code = log.status_code || 200;
  const isErr = code >= 400 || !!log.error_message;
  if (!isErr) return buildSuccessRca(log, isZh);
  // 499 is synthesized by the gateway on downstream abort and must be
  // classified before any upstream-failure heuristic.
  if (log.status_code === 499) return buildClientClosedRca(log, isZh);
  const errStr = (log.error_message || '').toLowerCase();
  return buildUpstreamErrorRca(log, code, errStr, isZh);
}
