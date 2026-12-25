import { Check, Copy, Info, Shield, Sparkles } from 'lucide-react';

function DocCodeBlock({ code, copyId, copiedKey, onCopy, isZh, label }) {
  const isCopied = copiedKey === copyId;
  return (
    <div className="rounded-xl border border-light overflow-hidden bg-code-bg text-code-text">
      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 text-[11px] font-mono text-secondary">
        <span>{label || 'CODE'}</span>
        {onCopy && (
          <button
            type="button"
            onClick={() => onCopy(code, copyId)}
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-code-text transition-colors cursor-pointer"
          >
            {isCopied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{isCopied ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制' : 'Copy')}</span>
          </button>
        )}
      </div>
      <pre className="p-4 text-xs font-mono overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function SectionHeading({ title, subtitle }) {
  return (
    <div className="border-b border-light pb-3">
      <h3 className="text-base font-semibold text-primary tracking-tight">{title}</h3>
      <p className="ui-meta mt-1">{subtitle}</p>
    </div>
  );
}

export function DocsQuickstartSection({ docBaseUrl, copiedKey, onCopy, isZh }) {
  const pyCode = `from openai import OpenAI

client = OpenAI(
    base_url="${docBaseUrl}",
    api_key="sk-airoute-xxxx",
)

response = client.chat.completions.create(
    model="deepseek-v3",
    messages=[{"role": "user", "content": "${isZh ? '你好！' : 'Hello!'}"}],
    stream=True,
)

for chunk in response:
    print(chunk.choices[0].delta.content or "", end="", flush=True)`;

  const curlCode = `curl -X POST "${docBaseUrl}/chat/completions" \\
  -H "Authorization: Bearer sk-airoute-xxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "deepseek-v3", "messages": [{"role": "user", "content": "Ping"}], "stream": true}'`;

  return (
    <div className="space-y-5">
      <SectionHeading
        title={isZh ? 'Python OpenAI SDK 接入指南' : 'Python OpenAI SDK Integration'}
        subtitle={isZh ? '将官方 OpenAI SDK 的 base_url 指向当前 Airoute 网关入口即可。' : 'Point the official OpenAI SDK base_url directly to your Airoute gateway.'}
      />
      <DocCodeBlock code={pyCode} copyId="py" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="PYTHON" />
      <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-900 dark:text-amber-200 space-y-1">
        <span className="font-semibold flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
          <span>{isZh ? '思维链字段透传说明' : 'Reasoning Stream Pass-through'}</span>
        </span>
        <p className="leading-relaxed opacity-90">
          {isZh
            ? '支持 OpenAI 兼容的 reasoning_content；原生 Anthropic 渠道保留签名思考块，跨协议请求的推理字段受目标协议能力约束。'
            : 'Handles OpenAI-compatible reasoning_content. Native Anthropic routes preserve signed thinking blocks; cross-protocol behavior follows target protocol limits.'}
        </p>
      </div>
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-primary">{isZh ? 'cURL 调试命令' : 'Quick cURL Test'}</h4>
        <DocCodeBlock code={curlCode} copyId="curl" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="SHELL" />
      </div>
    </div>
  );
}

export function DocsClaudeSection({ docOrigin, copiedKey, onCopy, isZh }) {
  const claudeCode = `import anthropic

client = anthropic.Anthropic(
    base_url="${docOrigin}",
    api_key="sk-airoute-xxxx",
)

message = client.messages.create(
    model="claude-3-7-sonnet",
    max_tokens=1024,
    messages=[{"role": "user", "content": "${isZh ? '请简述量子计算的核心原理。' : 'Briefly explain quantum computing.'}"}],
)
print(message.content[0].text)`;

  const countCode = `curl -X POST "${docOrigin}/v1/messages/count_tokens" \\
  -H "x-api-key: sk-airoute-xxxx" \\
  -H "anthropic-version: 2023-06-01" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "claude-3-7-sonnet", "messages": [{"role": "user", "content": "Hello world"}]}'`;

  return (
    <div className="space-y-5">
      <SectionHeading
        title={isZh ? 'Anthropic Claude Messages API 接入' : 'Anthropic Claude Messages API'}
        subtitle={isZh ? '支持 Claude Code、Cursor、Cline 等客户端直接使用 Anthropic 原生协议调用。' : 'Use Claude Code, Cursor, and Cline directly via the native Anthropic protocol.'}
      />
      <DocCodeBlock code={claudeCode} copyId="claude" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="PYTHON · ANTHROPIC" />
      <div className="p-4 rounded-xl bg-brand-selected border border-brand/20 text-xs text-primary space-y-1">
        <span className="font-semibold text-brand-active flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5" />
          <span>{isZh ? '全双工协议转换特性' : 'Full-Duplex Protocol Translation'}</span>
        </span>
        <p className="text-secondary leading-relaxed">
          {isZh
            ? '标准文本与工具调用可自动转译至 OpenAI 兼容上游；签名思考块与原生缓存标记需路由至 Anthropic 原生渠道。'
            : 'Text and tool calls translate cleanly to OpenAI-compatible upstreams; signed thinking blocks and cache markers require native Anthropic channels.'}
        </p>
      </div>
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-primary">{isZh ? 'Token 预估 (/v1/messages/count_tokens)' : 'Token Counting (/v1/messages/count_tokens)'}</h4>
        <DocCodeBlock code={countCode} copyId="count" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="SHELL" />
      </div>
    </div>
  );
}

export function DocsMultimodalSection({ isZh }) {
  const endpoints = [
    ['01', isZh ? '图像生成' : 'Image Generation', 'POST', '/v1/images/generations', '{"model": "flux-1-schnell", "prompt": "minimalist studio desk", "size": "1024x1024"}'],
    ['02', isZh ? '语音合成 TTS' : 'Text-to-Speech', 'POST', '/v1/audio/speech', '{"model": "tts-1", "input": "Hello world", "voice": "alloy", "response_format": "mp3"}'],
    ['03', isZh ? 'Whisper 语音转录' : 'Speech Transcription', 'POST', '/v1/audio/transcriptions', 'multipart/form-data: file=@recording.mp3; model=whisper-large-v3-turbo'],
    ['04', isZh ? '异步视频生成与轮询' : 'Video Generation & Poll', 'POST', '/v1/videos', 'GET /v1/videos/:id -> status: queued | in_progress | completed | failed; GET /v1/videos/:id/content'],
    ['05', isZh ? '文本向量化 Embeddings' : 'Text Embeddings', 'POST', '/v1/embeddings', '{"model": "text-embedding-3-small", "input": "enterprise ai gateway"}'],
  ];
  return (
    <div className="space-y-4">
      <SectionHeading
        title={isZh ? '多模态 API 接口规范' : 'Multimodal API Specifications'}
        subtitle={isZh ? '图像、语音、视频与向量接口均共享统一熔断、限流与计费管道。' : 'Images, audio, video, and embeddings share unified failover, rate limits, and metering.'}
      />
      <div className="divide-y divide-light rounded-xl border border-light overflow-hidden">
        {endpoints.map(([num, title, method, path, sample]) => (
          <div key={path} className="p-4 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-primary">
                <span className="font-mono text-brand-active mr-2">{num}</span>
                {title}
              </span>
              <code className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-subtle border border-light font-mono text-[11px] text-primary">
                <span className="text-emerald-600 dark:text-emerald-400 font-semibold">{method}</span>
                {path}
              </code>
            </div>
            <pre className="p-3 rounded-lg bg-code-bg text-code-text font-mono text-[11px] overflow-x-auto">{sample}</pre>
          </div>
        ))}
      </div>
    </div>
  );
}

function DocsCascadingSection({ isZh }) {
  const rules = [
    [isZh ? '精确别名重写' : 'Exact Alias Rewrite', 'yy/xxx/xx:xxx/xx', isZh ? '将客户端请求的别名精准重写为上游实际模型标识。' : 'Rewrites client alias verbatim to the upstream model ID.'],
    [isZh ? '前缀通配映射' : 'Prefix Wildcard Mapping', 'org/dept/*:*', isZh ? '自动剥离组织或部门层级前缀后再发往目标集群。' : 'Strips organization or department prefix before dispatching.'],
    [isZh ? '服务商定向路由' : 'Provider Auto-Prefix', '<ProviderName>/<Model>', isZh ? '当多家上游提供同名模型时，直接指定渠道名定向调用。' : 'Pin a specific provider channel when multiple expose the same model.'],
  ];
  return (
    <div className="space-y-4">
      <SectionHeading
        title={isZh ? '级联模型别名与通配映射' : 'Cascading Model Aliases & Wildcard Rewriting'}
        subtitle={isZh ? '不设斜杠深度限制，支持多组织层级命名与任意前缀重写。' : 'Unlimited slash depth for multi-org hierarchies and prefix rewriting.'}
      />
      <div className="divide-y divide-light rounded-xl border border-light overflow-hidden">
        {rules.map(([title, syntax, desc]) => (
          <div key={syntax} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="space-y-0.5">
              <div className="font-semibold text-primary">{title}</div>
              <p className="text-secondary">{desc}</p>
            </div>
            <code className="font-mono text-[11px] px-2.5 py-1 rounded-md bg-brand-selected text-brand-active border border-brand/20 shrink-0">
              {syntax}
            </code>
          </div>
        ))}
      </div>
    </div>
  );
}

function DocsRerankSection({ docOrigin, copiedKey, onCopy, isZh }) {
  const rerankCode = `curl -X POST "${docOrigin}/v1/rerank" \\
  -H "Authorization: Bearer sk-airoute-xxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"model":"bge-reranker-large","query":"AI gateway HA","documents":["Pre-token failover","Sunny weather"],"top_n":2}'`;
  return (
    <div className="space-y-4">
      <SectionHeading
        title={isZh ? 'Rerank 检索重排 API 规范' : 'Rerank Retrieval API Spec (/v1/rerank)'}
        subtitle={isZh ? '兼容 Cohere、Hugging Face TEI、Xinference 与 Infinity 重排协议。' : 'Compatible with Cohere, Hugging Face TEI, Xinference, and Infinity.'}
      />
      <DocCodeBlock code={rerankCode} copyId="rerank" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="POST /v1/rerank" />
      <div className="p-4 rounded-xl bg-subtle/70 border border-light text-xs text-secondary flex items-start gap-2.5">
        <Shield className="w-4 h-4 text-brand-active shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          {isZh ? '首选重排渠道异常时自动尝试已配置的备用渠道，结合断路器防止级联超时。' : 'Automatically tries configured backup reranker channels on primary errors.'}
        </p>
      </div>
    </div>
  );
}

function DocsDeploySection({ copiedKey, onCopy, isZh }) {
  return (
    <div className="space-y-5">
      <SectionHeading
        title={isZh ? '生产环境高可用集群部署' : 'Production High-Availability Deployment'}
        subtitle={isZh ? '提供双副本 Docker Compose 滚动升级脚本与 Kubernetes Helm Chart。' : 'Ships with dual-replica Docker Compose rolling scripts and Kubernetes Helm charts.'}
      />
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-primary">{isZh ? '1. Docker Compose（双副本 Gateway + Nginx LB）' : '1. Docker Compose (2 Replicas + Nginx LB)'}</h4>
        <DocCodeBlock code="make docker-rebuild" copyId="compose" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="DOCKER COMPOSE" />
      </div>
      <div className="space-y-2">
        <h4 className="text-xs font-semibold text-primary">{isZh ? '2. Kubernetes Helm 部署' : '2. Kubernetes Helm Chart'}</h4>
        <DocCodeBlock code="helm install airoute ./helm/airoute -n gateway --create-namespace" copyId="helm" copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} label="HELM" />
      </div>
    </div>
  );
}

export function DocsAdvancedSection({ section, docOrigin, copiedKey, onCopy, isZh }) {
  if (section === 'cascading') return <DocsCascadingSection isZh={isZh} />;
  if (section === 'rerank') return <DocsRerankSection docOrigin={docOrigin} copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} />;
  return <DocsDeploySection copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} />;
}
