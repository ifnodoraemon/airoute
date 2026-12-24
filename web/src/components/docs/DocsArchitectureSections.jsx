import { Cpu, Image, Info, Layers, MessageSquare, Server, Shield, Sparkles, Video, Volume2 } from 'lucide-react';

function ProtocolTable({ isZh }) {
  const rows = [
    ['OpenAI Chat', '/v1/chat/completions', isZh ? 'OpenAI、DeepSeek、Claude、Gemini 及主流推理集群' : 'OpenAI, DeepSeek, Claude, Gemini & inference clusters'],
    ['OpenAI Responses', '/v1/responses', isZh ? '新一代智能体协议，支持全格式转译与流式推导' : 'Agentic protocol with full translation & streaming'],
    ['Claude Messages', '/v1/messages', isZh ? 'Anthropic 官方、OpenAI 格式上游及私有推理集群' : 'Official Anthropic, OpenAI upstreams & private stacks'],
    ['Google Gemini', '/v1beta/models/*', isZh ? 'Gemini 官方与 OpenAI 格式上游全双工转译' : 'Official Gemini & OpenAI full-duplex translation'],
  ];
  return (
    <div className="overflow-x-auto rounded-lg border border-light">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="bg-subtle/70">
            <th className="ui-th">{isZh ? '下游接入协议' : 'Inbound Protocol'}</th>
            <th className="ui-th">{isZh ? '网关端点' : 'Endpoint'}</th>
            <th className="ui-th">{isZh ? '支持的上游后端' : 'Supported Upstreams'}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([proto, path, target]) => (
            <tr key={proto} className="ui-tr-hover">
              <td className="ui-td font-mono text-xs font-semibold text-brand-active">{proto}</td>
              <td className="ui-td font-mono text-xs text-primary">{path}</td>
              <td className="ui-td text-xs text-secondary">{target}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function MultimodalGrid({ isZh }) {
  const items = [
    { icon: MessageSquare, title: isZh ? '文本 / 对话' : 'Text / Chat', sub: isZh ? 'SSE 流式转发' : 'SSE Streaming' },
    { icon: Image, title: isZh ? '图像生成' : 'Image Gen', sub: '/v1/images/generations' },
    { icon: Volume2, title: isZh ? '语音 TTS / STT' : 'Audio TTS / STT', sub: isZh ? '二进制直通流' : 'Binary Audio Stream' },
    { icon: Video, title: isZh ? '视频生成' : 'Video Gen', sub: isZh ? '异步任务与轮询' : 'Async Jobs & Polling' },
  ];
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-light rounded-lg border border-light bg-page/60 overflow-hidden">
      {items.map(({ icon: Icon, title, sub }) => (
        <div key={title} className="p-3 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <Icon className="w-3.5 h-3.5 text-brand-active shrink-0" />
            <span>{title}</span>
          </div>
          <p className="text-[11px] font-mono text-secondary truncate">{sub}</p>
        </div>
      ))}
    </div>
  );
}

function ArchitectureFailoverAndProtocol({ isZh }) {
  return (
    <>
      <section className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm text-primary flex items-center gap-2">
            <span className="font-mono text-xs text-brand-active">01</span>
            <span>{isZh ? '首字前无感容灾兜底' : 'Pre-Token Failover'}</span>
          </h4>
          <span className="ui-chip font-mono text-[11px]">Pre-Token Retry</span>
        </div>
        <p className="text-xs text-secondary leading-relaxed">
          {isZh
            ? '首个内容分块发出前遇到上游 429 限流、5xx 或超时错误时，网关自动尝试备用渠道；已输出内容后的错误不会重试。'
            : 'On upstream 429, 5xx, or timeout before the first content chunk is committed, the gateway retries across backup channels.'}
        </p>
        <div className="rounded-lg bg-code-bg text-code-text p-3.5 font-mono text-xs space-y-1 overflow-x-auto">
          <div>{isZh ? '[客户端请求] -> Airoute -> 首选渠道 A (Primary)' : '[Client] -> Airoute -> Primary Channel A'}</div>
          <div className="text-amber-400">{isZh ? '  ↳ 命中 429 / 500 异常（尚未提交首字分块）' : '  ↳ Upstream 429 / 500 (before first chunk)'}</div>
          <div className="text-emerald-400">{isZh ? '  ↳ 切换至备用渠道 B 并继续 SSE 流式转发' : '  ↳ Switch to Backup Channel B and stream SSE'}</div>
        </div>
      </section>

      <section className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm text-primary flex items-center gap-2">
            <span className="font-mono text-xs text-brand-active">02</span>
            <Cpu className="w-3.5 h-3.5 text-secondary" />
            <span>{isZh ? '智能探测与全双工协议转换' : 'Smart Probing & Protocol Translation'}</span>
          </h4>
          <span className="ui-chip font-mono text-[11px]">Bi-Directional</span>
        </div>
        <p className="text-xs text-secondary leading-relaxed">
          {isZh
            ? '原生支持 OpenAI、Claude Messages 与 Gemini 协议实时互转；原生 Anthropic 路由完整保留签名思考块。'
            : 'Natively translates across OpenAI, Claude Messages, and Gemini while preserving signed thinking blocks on native Anthropic routes.'}
        </p>
        <ProtocolTable isZh={isZh} />
      </section>
    </>
  );
}

function ArchitecturePipelineAndDeploy({ isZh }) {
  return (
    <>
      <section className="p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="font-semibold text-sm text-primary flex items-center gap-2">
            <span className="font-mono text-xs text-brand-active">03</span>
            <Layers className="w-3.5 h-3.5 text-secondary" />
            <span>{isZh ? '全模态统一治理管道' : 'Unified Multimodal Pipeline'}</span>
          </h4>
          <span className="ui-chip font-mono text-[11px]">Shared Metering</span>
        </div>
        <p className="text-xs text-secondary leading-relaxed">
          {isZh
            ? '对话、生图、语音与视频任务共享同一套租户鉴权、速率限流、断路器隔离与审计计量基础设施。'
            : 'Chat, images, speech, and video share unified auth, rate-limiting, circuit-breaker, and metering infrastructure.'}
        </p>
        <MultimodalGrid isZh={isZh} />
      </section>

      <section className="p-5 space-y-2">
        <h4 className="font-semibold text-sm text-primary flex items-center gap-2">
          <span className="font-mono text-xs text-brand-active">04</span>
          <Server className="w-3.5 h-3.5 text-secondary" />
          <span>{isZh ? '单机与多副本部署' : 'Single-Node & Multi-Replica Deployment'}</span>
        </h4>
        <p className="text-xs text-secondary leading-relaxed">
          {isZh
            ? '单副本可使用 SQLite；多副本需 PostgreSQL、Redis 失效广播与共享签名密钥。路由配置缓存在内存，计费与控制面依赖数据库事务。'
            : 'Single-node uses SQLite; multi-replica uses PostgreSQL, Redis cache invalidation, and a shared signing secret.'}
        </p>
      </section>
    </>
  );
}

export function DocsArchitectureSection({ isZh }) {
  return (
    <div className="space-y-6">
      <div className="border-b border-light pb-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-brand-active" />
          <h3 className="text-base font-semibold text-primary tracking-tight">
            {isZh ? '核心架构与高可用设计规范' : 'Architecture & High-Availability Design'}
          </h3>
        </div>
        <p className="ui-meta mt-1">
          {isZh ? '面向私有化与高并发部署的统一 AI 网关，内置双向协议转译与首字前容灾回退。' : 'High-concurrency self-hosted AI gateway with full-duplex protocol translation and pre-token failover.'}
        </p>
      </div>

      <div className="divide-y divide-light rounded-xl border border-light overflow-hidden">
        <ArchitectureFailoverAndProtocol isZh={isZh} />
        <ArchitecturePipelineAndDeploy isZh={isZh} />
      </div>
    </div>
  );
}

export function DocsPhilosophySection({ isZh }) {
  const pillars = [
    ['01', isZh ? '架构极简：内存路由缓存' : 'In-Memory Routing Cache', isZh ? '路由配置常驻内存，控制面与计费由数据库事务保障；多副本通过 PostgreSQL 与 Redis 实时同步。' : 'Routing tables stay in memory while billing and control plane remain transactional across replicas.'],
    ['02', isZh ? '交互极简：预设与自动推导' : '1-Click Provider Presets', isZh ? '内置主流提供商预设，粘贴 Base URL 即可自动推导引擎类型与探测可用模型，减少重复配置。' : 'Built-in presets infer engine types and probe models from a pasted Base URL with minimal setup.'],
    ['03', isZh ? '信息极简：渐进式呈现' : 'Progressive Disclosure', isZh ? '表单优先呈现核心必填项，高级协议矩阵、级联映射、权重与熔断参数按需展开，降低认知负担。' : 'Core forms keep required fields prominent while tucking advanced mappings and thresholds into drawers.'],
    ['04', isZh ? '工程极简：透明容灾自愈' : 'Transparent Self-Healing', isZh ? '首字前遇上游故障自动切换备用渠道，三态断路器隔离异常节点并在冷却后自动半开探测。' : 'Automatic pre-token failover paired with 3-state circuit breakers isolates faults and probes recovery.'],
  ];
  return (
    <div className="space-y-6">
      <div className="border-b border-light pb-4">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-brand-active" />
          <h3 className="text-base font-semibold text-primary tracking-tight">
            {isZh ? '产品哲学：少即是多' : 'Product Philosophy: Less, but better'}
          </h3>
        </div>
        <p className="ui-meta mt-1 leading-relaxed">
          {isZh ? '源自 Dieter Rams 设计准则：通过克制的工程与界面设计，专注做好流式转发、容灾调度与精确计量。' : 'Inspired by Dieter Rams: exercise restraint to focus on streaming throughput, failover, and precise metering.'}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 divide-light rounded-xl border border-light overflow-hidden">
        {pillars.map(([num, title, desc], i) => (
          <div
            key={num}
            className={`p-5 space-y-2 ${i % 2 === 1 ? 'md:border-l md:border-light' : ''} ${i >= 2 ? 'md:border-t md:border-light' : ''}`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
              <span className="font-mono text-brand-active">{num}</span>
              <span>{title}</span>
            </div>
            <p className="text-xs text-secondary leading-relaxed">{desc}</p>
          </div>
        ))}
      </div>

      <div className="p-4 rounded-xl bg-subtle/60 border border-light text-xs flex items-start gap-3">
        <Info className="w-4 h-4 text-brand-active shrink-0 mt-0.5" />
        <div className="space-y-0.5 leading-relaxed">
          <span className="font-semibold block text-primary">
            {isZh ? '“Less, but better —— 好的设计是尽可能少的设计。”' : '"Less, but better — Good design is as little design as possible."'}
          </span>
          <span className="text-secondary">
            {isZh ? 'Airoute 致力于提供低时延、可观测且无冗余噪声的企业级 AI 路由体验。' : 'Airoute delivers a low-latency, observable, noise-free AI routing gateway experience.'}
          </span>
        </div>
      </div>
    </div>
  );
}
