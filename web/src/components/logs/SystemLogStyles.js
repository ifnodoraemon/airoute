export const LEVEL_OPTIONS = ['ALL', 'ERROR', 'WARN', 'INFO', 'DEBUG'];

export function getCategoryOptions(isZh) {
  return [
    { id: 'all', label: isZh ? '全部' : 'All' },
    { id: 'breaker', label: isZh ? '熔断/断路器' : 'Breaker' },
    { id: 'prober', label: isZh ? '探活探测' : 'Prober' },
    { id: 'sync', label: isZh ? '集群同步' : 'Sync' },
    { id: 'router', label: isZh ? '路由调度' : 'Router' },
    { id: 'billing', label: isZh ? '计费扣费' : 'Billing' },
  ];
}

export function getLevelStyle(level) {
  switch (level) {
    case 'ERROR':
      return 'text-rose-400 bg-rose-950/40 border-rose-800/60';
    case 'WARN':
      return 'text-amber-400 bg-amber-950/40 border-amber-800/60';
    case 'INFO':
      return 'text-emerald-400 bg-emerald-950/40 border-emerald-800/60';
    case 'DEBUG':
      return 'text-sky-400 bg-sky-950/40 border-sky-800/60';
    default:
      return 'text-slate-400 bg-slate-800/40 border-slate-700/60';
  }
}

export function getCategoryBadge(cat, isZh) {
  switch (cat) {
    case 'breaker':
      return { label: isZh ? '熔断/断路器' : 'Breaker', color: 'text-rose-400 bg-rose-950/60 border-rose-800/50' };
    case 'prober':
      return { label: isZh ? '渠道探活' : 'Prober', color: 'text-amber-400 bg-amber-950/60 border-amber-800/50' };
    case 'sync':
      return { label: isZh ? '集群同步' : 'Sync', color: 'text-blue-300 bg-brand/20 border-brand/40' };
    case 'router':
      return { label: isZh ? '路由调度' : 'Router', color: 'text-sky-300 bg-sky-950/60 border-sky-800/50' };
    case 'auth':
      return { label: isZh ? '鉴权配额' : 'Auth', color: 'text-blue-400 bg-blue-950/60 border-blue-800/50' };
    case 'billing':
      return { label: isZh ? '计费扣费' : 'Billing', color: 'text-emerald-400 bg-emerald-950/60 border-emerald-800/50' };
    default:
      return { label: isZh ? '系统内核' : 'System', color: 'text-slate-400 bg-slate-800/60 border-slate-700/50' };
  }
}
