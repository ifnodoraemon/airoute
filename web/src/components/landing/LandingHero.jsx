import { ArrowRight, Code, Server } from 'lucide-react';
import LandingTopologyCard from './LandingTopologyCard';

function HeroActions({ isZh, isLoggedIn, onEnterConsole, onOpenLogin, onViewDocs, scrollToSection }) {
  return (
    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
      <button
        type="button"
        onClick={isLoggedIn ? onEnterConsole : onOpenLogin}
        className="ui-btn-primary w-full sm:w-auto px-6 py-2.5 text-sm"
      >
        <Server className="w-4 h-4" />
        <span>{isLoggedIn ? (isZh ? '进入工作台' : 'Enter Console') : (isZh ? '进入企业控制台' : 'Enter Admin Console')}</span>
        <ArrowRight className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => (onViewDocs ? onViewDocs() : scrollToSection('docs'))}
        className="ui-btn-secondary w-full sm:w-auto px-6 py-2.5 text-sm"
      >
        <Code className="w-4 h-4 text-brand-active" />
        <span>{isZh ? '查阅接入指南' : 'View Documentation'}</span>
      </button>
    </div>
  );
}

export default function LandingHero({
  isZh, isLoggedIn, onEnterConsole, onOpenLogin, onViewStatus, onViewDocs, scrollToSection,
}) {
  return (
    <section className="relative pt-16 sm:pt-24 pb-20 px-6 overflow-hidden bg-page border-b border-light">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--border-light)_1px,transparent_1px)] [background-size:22px_22px] opacity-60 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_15%,#000_45%,transparent_100%)]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-32 left-1/2 -translate-x-1/2 w-[720px] h-[300px] rounded-full bg-brand/[0.07] dark:bg-brand/[0.14] blur-3xl"
      />
      <div className="relative max-w-6xl mx-auto text-center">
        <div className="max-w-3xl mx-auto space-y-6">
          <button
            type="button"
            onClick={onViewStatus}
            className="inline-flex items-center gap-2 rounded-full border border-light bg-surface/90 px-3.5 py-1.5 text-xs font-medium text-secondary hover:text-primary hover:border-brand/40 transition-colors shadow-[0_1px_2px_rgba(16,24,40,0.04)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
            title={isZh ? '查看状态页的实时检测结果' : 'View live checks on the status page'}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>{isZh ? '多协议统一网关 · 实时探测与熔断状态' : 'Multi-Protocol Gateway · Live health & breaker status'}</span>
            <ArrowRight className="w-3 h-3 text-brand-active" />
          </button>

          <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-bold tracking-tight leading-[1.12] text-primary">
            {isZh ? '大模型与多模态' : 'LLM & Multimodal'}
            <br />
            <span className="text-brand-active">
              {isZh ? '统一调度与高性能接入网关' : 'Unified AI Router & Gateway'}
            </span>
          </h1>

          <p className="text-sm sm:text-base text-secondary max-w-2xl mx-auto leading-relaxed">
            {isZh
              ? '一条高可用入口收口 OpenAI、Claude、Gemini、DeepSeek 与全模态管线，内置首字前容灾回退、前缀缓存会话亲和与细粒度成本审计。'
              : 'Route OpenAI, Claude, Gemini, DeepSeek, and multimodal pipelines through one resilient endpoint with pre-token failover, prefix-cache affinity, and granular FinOps auditing.'}
          </p>

          <HeroActions {...{ isZh, isLoggedIn, onEnterConsole, onOpenLogin, onViewDocs, scrollToSection }} />
        </div>

        <LandingTopologyCard isZh={isZh} />
      </div>
    </section>
  );
}
