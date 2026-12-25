const DEFAULT_MODELS = {
  chat: 'openai/gpt-chat',
  claude: 'anthropic/claude-sonnet',
  image: 'openai/image-generation',
  audio: 'openai/audio-transcribe',
  video: 'video/async-generation',
};

const HAN_PATTERN = /\p{Script=Han}/u;

function pickLiveModel(candidates, predicate, fallback) {
  const operational = candidates.find((item) => item.status !== 'degraded' && predicate(item));
  if (operational) return operational.model;
  const anyMatch = candidates.find(predicate);
  return anyMatch ? anyMatch.model : fallback;
}

export function resolveSnippetModels(publicModels = [], isZh = true) {
  const list = (Array.isArray(publicModels) ? publicModels : []).filter((item) => {
    if (!item || typeof item.model !== 'string' || !item.model.trim()) return false;
    return isZh || !HAN_PATTERN.test(item.model);
  });
  if (list.length === 0) return { ...DEFAULT_MODELS, synced: false };

  const isModality = (item, ...names) => names.includes((item.modality || 'chat').toLowerCase());
  const chat = pickLiveModel(list, (item) => isModality(item, 'chat', 'text', 'reasoning'), DEFAULT_MODELS.chat);
  const claude = pickLiveModel(
    list,
    (item) => /claude|anthropic/i.test(item.model),
    chat !== DEFAULT_MODELS.chat ? chat : DEFAULT_MODELS.claude,
  );
  const image = pickLiveModel(list, (item) => isModality(item, 'image', 'images'), DEFAULT_MODELS.image);
  const audio = pickLiveModel(list, (item) => isModality(item, 'audio', 'speech'), DEFAULT_MODELS.audio);
  const video = pickLiveModel(list, (item) => isModality(item, 'video'), DEFAULT_MODELS.video);
  return { chat, claude, image, audio, video, synced: true };
}

export function getLandingSnippets(origin, isZh, publicModels = []) {
  const prompt = isZh ? '请介绍统一 AI 网关的接入优势' : 'Explain the benefits of a unified AI gateway.';
  const models = resolveSnippetModels(publicModels, isZh);
  return {
    python: pythonSnippet(origin, prompt, isZh, models),
    claude: claudeSnippet(origin, prompt, isZh, models),
    curl: curlSnippet(origin, prompt, isZh, models),
    multimodal: multimodalSnippet(origin, isZh, models),
    session: sessionSnippet(isZh),
  };
}

function pythonSnippet(origin, prompt, isZh, models) {
  const note = models.synced
    ? (isZh ? '已自动填充当前网关在线模型，也可替换为控制台已接入的任意厂商模型' : 'Pre-filled with a live model on this gateway; swap in any configured provider model.')
    : (isZh ? '请替换为控制台已接入的任意厂商模型（OpenAI / Gemini / DeepSeek / Claude 等）' : 'Replace with any provider model configured in your console (OpenAI, Gemini, DeepSeek, Claude, etc.).');
  return `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/v1",
    api_key="sk-airoute-your-api-key",
    default_headers={"X-Session-ID": "session_user_001"}
)

# ${note}
response = client.chat.completions.create(
    model="${models.chat}",
    messages=[{"role": "user", "content": "${prompt}"}],
    stream=True,
)

for chunk in response:
    if chunk.choices:
        print(chunk.choices[0].delta.content or "", end="", flush=True)`;
}

function claudeSnippet(origin, prompt, isZh, models) {
  return `import anthropic

client = anthropic.Anthropic(
    base_url="${origin}",
    api_key="sk-airoute-your-api-key",
)

# ${isZh ? '通过 Messages API 调用已配置的模型（支持原生 Anthropic 与协议转译）' : 'Call a configured model through the Messages API (native Anthropic or protocol translation).'}
message = client.messages.create(
    model="${models.claude}",
    max_tokens=2048,
    messages=[{"role": "user", "content": "${prompt}"}]
)
print(message.content[0].text)`;
}

function curlSnippet(origin, prompt, isZh, models) {
  return `# ${isZh ? '标准对话推理与流式输出' : 'Chat Completions with streaming output.'}
curl -X POST "${origin}/v1/chat/completions" \\
  -H "Authorization: Bearer sk-airoute-your-api-key" \\
  -H "X-Session-ID: session_user_001" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${models.chat}",
    "messages": [{"role": "user", "content": "${prompt}"}],
    "stream": true
  }'`;
}

function multimodalSnippet(origin, isZh, models) {
  return `# 1. ${isZh ? '图像生成；替换为已配置的生图上游模型' : 'Image generation; use a configured image model.'}
curl -X POST "${origin}/v1/images/generations" \\
  -H "Authorization: Bearer sk-airoute-your-api-key" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${models.image}", "prompt": "${isZh ? '极简科技风 AI 路由器' : 'A minimalist AI router with a modern technology aesthetic'}", "size": "1024x1024"}'

# 2. ${isZh ? '音频转写' : 'Audio transcription.'}
curl -X POST "${origin}/v1/audio/transcriptions" \\
  -H "Authorization: Bearer sk-airoute-your-api-key" \\
  -F file="@speech.mp3" \\
  -F model="${models.audio}"

# 3. ${isZh ? '视频生成、状态查询与下载' : 'Video generation, status polling, and download.'}
curl -X POST "${origin}/v1/videos" \\
  -H "Authorization: Bearer sk-airoute-your-api-key" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "${models.video}", "prompt": "${isZh ? '未来城市的雨夜' : 'A rainy night in a futuristic city'}", "seconds": "8", "size": "1280x720"}'

curl "${origin}/v1/videos/video_xxx" \\
  -H "Authorization: Bearer sk-airoute-your-api-key"

curl "${origin}/v1/videos/video_xxx/content" \\
  -H "Authorization: Bearer sk-airoute-your-api-key" \\
  -o video.mp4`;
}

function sessionSnippet(isZh) {
  return isZh
    ? `# 会话黏连与 Prompt 缓存
# 在请求头中携带 X-Session-ID: <session_id>。
# 网关优先复用同一渠道；失败时可转移至备用渠道。
# 缓存命中、实际时延与折扣取决于上游和部署配置。`
    : `# Session affinity and prompt caching.
# Include X-Session-ID: <session_id> in request headers.
# The gateway prefers the same channel and can fail over to a backup.
# Cache hits, latency, and discounts depend on the upstream and deployment.`;
}

export function getSnippetTabs(isZh) {
  return [
    { id: 'python', label: 'Python (OpenAI)' },
    { id: 'claude', label: 'Anthropic Claude' },
    { id: 'curl', label: isZh ? 'cURL 命令行' : 'cURL CLI' },
    { id: 'multimodal', label: isZh ? '全模态 API' : 'Multimodal API' },
    { id: 'session', label: isZh ? '会话缓存' : 'Session Cache' },
  ];
}
