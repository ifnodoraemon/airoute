import { ArrowRight, CheckCircle2, Cpu, ShieldCheck, Terminal, Zap } from 'lucide-react';

const CLIENTS = [
  { name: 'OpenAI SDK', proto: '/v1/chat · /responses' },
  { name: 'Claude Code', proto: '/v1/messages' },
  { name: 'Gemini CLI', proto: '/v1beta/models' },
];

const UPSTREAMS = [
  { name: 'OpenAI', roleZh: '主路由', roleEn: 'Primary', latency: '142 ms', tone: 'bg-emerald-500' },
  { name: 'Anthropic', roleZh: '缓存亲和', roleEn: 'Affinity', latency: '168 ms', tone: 'bg-emerald-500' },
  { name: 'Google Gemini', roleZh: '全模态', roleEn: 'Multimodal', latency: '195 ms', tone: 'bg-emerald-500' },
  { name: 'DeepSeek', roleZh: '降级热备', roleEn: 'Failover', latency: '154 ms', tone: 'bg-brand' },
];

function coreModules(isZh) {
  return [
    { title: isZh ? '协议双向转译' : 'Protocol Translation', code: 'OpenAI ⇄ Claude ⇄ Gemini' },
    { title: isZh ? '前缀缓存亲和' : 'Prefix Cache Affinity', code: 'Session Pinning' },
    { title: isZh ? '三态断路熔断' : '3-State Circuit Breaker', code: 'CLOSED · OPEN · HALF' },
    { title: isZh ? '闲时计费引擎' : 'Off-Peak FinOps', code: 'Slot & Tier Multiplier' },
  ];
}

function ClientColumn({ isZh }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-mono text-secondary">
        <Terminal className="w-3.5 h-3.5 text-brand-active" />
        <span>{isZh ? '客户端与智能体接入' : 'CLIENT SDKS & AGENTS'}</span>
      </div>
      <div className="divide-y divide-light rounded-lg border border-light bg-page/60">
        {CLIENTS.map((client) => (
          <div key={client.name} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-primary">{client.name}</span>
            <code className="text-[11px] font-mono text-secondary">{client.proto}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

function EngineColumn({ isZh }) {
  const modules = coreModules(isZh);
  return (
    <div className="rounded-xl border border-brand/30 bg-brand-selected/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-brand/20">
        <div className="flex items-center gap-2">
          <span className="w-6 h-6 rounded-md bg-brand text-white flex items-center justify-center shrink-0">
            <Zap className="w-3.5 h-3.5 fill-white" />
          </span>
          <span className="text-xs font-semibold text-primary">Airoute Engine</span>
        </div>
        <span className="inline-flex items-center gap-1 text-[11px] font-mono text-brand-active font-medium">
          <Cpu className="w-3 h-3" />
          Go · SSE
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {modules.map((mod) => (
          <div key={mod.code} className="rounded-lg bg-surface/90 border border-light px-3 py-2">
            <div className="text-xs font-medium text-primary">{mod.title}</div>
            <div className="text-[11px] font-mono text-secondary mt-0.5 truncate">{mod.code}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

function UpstreamColumn({ isZh }) {
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1.5 text-[11px] font-mono text-secondary">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
        <span>{isZh ? '多活上游算力池' : 'ACTIVE-ACTIVE UPSTREAMS'}</span>
      </div>
      <div className="divide-y divide-light rounded-lg border border-light bg-page/60">
        {UPSTREAMS.map((node) => (
          <div key={node.name} className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className={`w-1.5 h-1.5 rounded-full ${node.tone} shrink-0`} />
              <span className="font-medium text-primary truncate">{node.name}</span>
              <span className="text-[11px] text-secondary hidden xl:inline">
                {isZh ? node.roleZh : node.roleEn}
              </span>
            </div>
            <span className="font-mono text-[11px] tabular-nums text-secondary shrink-0">{node.latency}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function LandingTopologyCard({ isZh }) {
  return (
    <div className="ui-card text-left overflow-hidden mt-12">
      <div className="px-4 sm:px-5 py-2.5 border-b border-light bg-subtle/60 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-secondary">
        <span className="inline-flex items-center gap-1.5 text-primary font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
          {isZh ? '请求调度与容灾链路示意' : 'Dispatch & Failover Pipeline'}
        </span>
        <div className="flex flex-wrap items-center gap-3 tabular-nums">
          <span>{isZh ? '首字前无感切换' : 'Pre-token failover'}</span>
          <span className="text-light">|</span>
          <span className="text-brand-active font-medium">OpenAI · Anthropic · Gemini</span>
        </div>
      </div>
      <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-[1fr_auto_1.35fr_auto_1fr] items-center gap-4">
        <ClientColumn isZh={isZh} />
        <ArrowRight className="hidden lg:block w-4 h-4 text-secondary/70 shrink-0" />
        <EngineColumn isZh={isZh} />
        <ArrowRight className="hidden lg:block w-4 h-4 text-secondary/70 shrink-0" />
        <UpstreamColumn isZh={isZh} />
      </div>
    </div>
  );
}
