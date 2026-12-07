const URL_NAME_RULES = [
  [['deepseek'], 'deepseek-provider'],
  [['anthropic'], 'claude-provider'],
  [['openai'], 'openai-provider'],
  [['aiplatform.googleapis.com'], 'vertex-provider'],
  [['gemini', 'googleapis'], 'gemini-provider'],
  [['ollama', '11434'], 'ollama-local'],
  [['gpustack'], 'gpustack-cluster'],
  [['zhipu', 'bigmodel'], 'zhipu-glm'],
  [['doubao', 'volces'], 'doubao-provider'],
  [['moonshot', 'kimi'], 'kimi-provider'],
  [['dashscope', 'aliyuncs'], 'aliyun-dashscope'],
  [['qianfan', 'baidubce'], 'baidu-qianfan'],
  [['hunyuan', 'tencentcloudapi'], 'tencent-hunyuan'],
];

const URL_TYPE_RULES = [
  [['anthropic'], 'anthropic'],
  [['deepseek'], 'deepseek'],
  [['aiplatform.googleapis.com'], 'vertex'],
  [['gemini', 'googleapis'], 'gemini'],
  [['ollama', '11434'], 'ollama'],
  [['gpustack'], 'gpustack'],
];

function matchRule(lower, rules) {
  const hit = rules.find(([tokens]) => tokens.some((token) => lower.includes(token)));
  return hit ? hit[1] : null;
}

export function inferChannelFromBaseUrl(val, currentName) {
  const lower = val.toLowerCase();
  const updates = { base_url: val };
  if (!currentName || currentName === 'gpustack-primary') {
    const inferredName = matchRule(lower, URL_NAME_RULES);
    if (inferredName) updates.name = inferredName;
  }
  const inferredType = matchRule(lower, URL_TYPE_RULES);
  if (inferredType) updates.type = inferredType;
  return updates;
}

export function getBaseUrlPlaceholder(type, isZh) {
  if (type === 'ollama') {
    return isZh
      ? '例如: http://<宿主机IP或容器服务名>:11434/v1'
      : 'e.g. http://<host-ip-or-container>:11434/v1';
  }
  if (type === 'vllm') {
    return isZh
      ? '例如: http://<宿主机IP或集群域名>:8000/v1'
      : 'e.g. http://<host-ip-or-cluster>:8000/v1';
  }
  if (type === 'gpustack') {
    return isZh
      ? '例如: http://<GPUStack服务IP或集群域名>/v1-openai'
      : 'e.g. http://<gpustack-ip-or-domain>/v1-openai';
  }
  return isZh
    ? 'https://api.deepseek.com 或私有网关端点'
    : 'https://api.deepseek.com or private gateway endpoint';
}

export function getQuickPresets(isZh) {
  return [
    { key: 'deepseek', label: 'DeepSeek', badge: isZh ? '官方' : 'Official' },
    { key: 'gpustack', label: 'GPUStack', badge: isZh ? '私有集群' : 'Cluster' },
    { key: 'zhipu', label: '智谱 GLM', badge: isZh ? '主流' : 'GLM' },
    { key: 'doubao', label: '火山豆包', badge: isZh ? '多模态' : 'Multimodal' },
    { key: 'moonshot', label: '月之暗面 Kimi', badge: isZh ? '长文本' : 'Kimi' },
    { key: 'aliyun', label: '阿里百炼', badge: isZh ? '通义千问' : 'Qwen' },
    { key: 'baidu', label: '百度千帆', badge: isZh ? '文心' : 'ERNIE' },
    { key: 'tencent', label: '腾讯混元', badge: isZh ? '混元' : 'Hunyuan' },
    { key: 'openai', label: 'OpenAI', badge: isZh ? '全协议' : 'Full Suite' },
    { key: 'anthropic', label: 'Claude', badge: 'Anthropic' },
    { key: 'gemini', label: 'Google Gemini', badge: isZh ? '多模态' : 'Multimodal' },
    { key: 'vertex', label: 'Google Vertex AI', badge: 'ADC' },
    { key: 'ollama', label: 'Ollama', badge: isZh ? '本地开源' : 'Local' },
    { key: 'vllm', label: 'vLLM', badge: isZh ? '自建集群' : 'vLLM' },
  ];
}
