import { Cpu, Image, Layers, MessageSquare, Server, Shield, Video, Volume2 } from 'lucide-react';
import LandingPricing from './LandingPricing';

function capabilityItems(isZh) {
  return [
    {
      index: '01',
      icon: Shield,
      tag: 'FAILOVER',
      title: isZh ? '首字前无感容灾' : 'Pre-Token Failover',
      detail: isZh
        ? '在流式内容提交前遇到上游 429 限流、5xx 或网络抖动时，自动切换至同优先级或备用渠道重试，下游零感知。'
        : 'Automatically retries across healthy backup channels on 429, 5xx, or transport failures before any stream chunk is committed.',
    },
    {
      index: '02',
      icon: Cpu,
      tag: 'ADAPTER',
      title: isZh ? '全协议双向转译' : 'Bi-Directional Translation',
      detail: isZh
        ? '统一承接 OpenAI Chat/Responses、Claude Messages 与 Gemini 协议；原生 Anthropic 路由完整保留签名思考块。'
        : 'Ingests OpenAI Chat/Responses, Claude Messages, and Gemini requests; native Anthropic routes preserve signed thinking blocks.',
    },
    {
      index: '03',
      icon: Layers,
      tag: 'MULTIMODAL',
      title: isZh ? '全模态统一治理' : 'Unified Multimodal Pipe',
      detail: isZh
        ? '文本推理、生图、语音合成/转写与异步视频任务共享同一套租户鉴权、速率限流、额度预扣与审计染色流水线。'
        : 'Text reasoning, image, speech, and asynchronous video share one auth, rate-limit, budget reservation, and audit pipeline.',
    },
    {
      index: '04',
      icon: Server,
      tag: 'RESILIENCE',
      title: isZh ? '多活热备与故障自愈' : 'Active-Active Resilience',
      detail: isZh
        ? '无状态双节点结合 Redis 配置失效广播、后台健康探测与三态断路器隔离，故障恢复后自动半开试探切回。'
        : 'Stateless replicas backed by Redis invalidation, active health probes, and 3-state circuit breakers isolate faults and probe recovery.',
    },
  ];
}

function modalityItems(isZh) {
  return [
    {
      icon: MessageSquare,
      title: isZh ? '文本与深度推理' : 'Text & Reasoning',
      path: '/v1/chat/completions',
      detail: isZh
        ? '统一接入 OpenAI、Anthropic、Google Gemini、DeepSeek 及主流开源/国产模型生态；会话亲和优先复用上游前缀缓存。'
        : 'Connect OpenAI, Anthropic, Google Gemini, DeepSeek, and open-weight model ecosystems with session affinity for upstream prompt caches.',
    },
    {
      icon: Image,
      title: isZh ? '图像生成与视觉' : 'Image & Vision',
      path: '/v1/images/generations',
      detail: isZh ? '转发生图请求并支持 S3 兼容对象存储工件管理，适配主流多模态上游。' : 'Route image generation with optional S3-compatible artifact storage across major upstream providers.',
    },
    {
      icon: Volume2,
      title: isZh ? '实时语音与转写' : 'Audio & Speech',
      path: '/v1/audio/transcriptions',
      detail: isZh
        ? '统一托管主流语音合成 (TTS) 与多语种语音识别/转写服务，支持按时长或字符计费。'
        : 'Unified routing for TTS speech synthesis and multilingual audio transcription with duration or character metering.',
    },
    {
      icon: Video,
      title: isZh ? '异步视频生成' : 'Video Generation',
      path: '/v1/videos',
      detail: isZh ? '兼容 OpenAI Videos API：异步创建、状态查询（/v1/videos/:id）与成片下载（/v1/videos/:id/content）。' : 'OpenAI Videos API: create asynchronous jobs, poll /v1/videos/{id}, and download /v1/videos/{id}/content.',
    },
  ];
}

function BentoCapabilities({ isZh }) {
  const items = capabilityItems(isZh);
  return (
    <section id="features" className="py-20 sm:py-24 px-6 max-w-6xl mx-auto w-full space-y-10">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-2 max-w-xl">
          <span className="text-xs font-mono font-medium text-brand-active">ARCHITECTURE</span>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-primary">
            {isZh ? '工业级可靠性与核心架构' : 'Industrial-Grade Reliability & Core Architecture'}
          </h2>
        </div>
        <p className="text-sm text-secondary max-w-md">
          {isZh ? '专为高并发生产环境设计，将路由、容灾、缓存亲和与成本控制收敛于单一二进制。' : 'Built for high-concurrency production traffic: routing, failover, cache affinity, and FinOps in one binary.'}
        </p>
      </div>
      <div className="ui-card overflow-hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 divide-light">
        {items.map(({ index, icon: Icon, tag, title, detail }, i) => (
          <article
            key={index}
            className={`p-6 sm:p-8 flex flex-col justify-between gap-5 transition-colors hover:bg-subtle/40 ${
              i % 2 === 1 ? 'md:border-l md:border-light' : ''
            } ${i >= 2 ? 'md:border-t md:border-light' : ''}`}
          >
            <div className="flex items-center justify-between text-xs font-mono text-secondary">
              <span className="inline-flex items-center gap-2">
                <span className="text-brand-active font-semibold tabular-nums">{index}</span>
                <span>{tag}</span>
              </span>
              <Icon className="w-4 h-4 text-secondary" />
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold text-base text-primary tracking-tight">{title}</h3>
              <p className="text-[13px] text-secondary leading-relaxed">{detail}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function EndpointMatrix({ isZh }) {
  const items = modalityItems(isZh);
  return (
    <section id="multimodal" className="py-20 sm:py-24 px-6 max-w-6xl mx-auto w-full space-y-10 border-t border-light">
      <div className="text-center max-w-2xl mx-auto space-y-2.5">
        <span className="text-xs font-mono font-medium text-brand-active">ENDPOINTS</span>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-primary">
          {isZh ? '全模态标准接口矩阵' : 'Unified Multimodal Endpoint Matrix'}
        </h2>
        <p className="text-sm text-secondary">
          {isZh ? '兼容主流客户端协议约定，替换 base_url 即可完成平滑接入。' : 'Drop-in standard paths — swap your base_url to route across providers.'}
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {items.map(({ icon: Icon, title, path, detail }) => (
          <article key={path} className="ui-card p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-brand/40 transition-colors">
            <div className="flex items-start gap-3.5">
              <div className="w-9 h-9 rounded-lg border border-light bg-subtle flex items-center justify-center text-primary shrink-0">
                <Icon className="w-4 h-4" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 className="font-semibold text-sm text-primary">{title}</h3>
                <p className="text-xs text-secondary leading-relaxed">{detail}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-code-bg text-code-text px-3 py-2 font-mono text-xs overflow-x-auto">
              <span className="text-[10px] font-semibold text-emerald-400 shrink-0">POST</span>
              <code className="truncate">{path}</code>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function LandingSections({ isZh, children }) {
  return (
    <>
      <BentoCapabilities isZh={isZh} />
      <EndpointMatrix isZh={isZh} />
      {children}
      <LandingPricing isZh={isZh} />
    </>
  );
}
