import { Sparkles, RefreshCw, BookOpen, Plus, Search, ShieldCheck, Workflow, ArrowRight, HardDrive } from 'lucide-react';
import SkillCards from './SkillCards';

export function SkillHubHeader({ isZh, storageStatus, onOpenGuide, onOpenCreate }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-light">
      <div>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-bold tracking-tight text-primary">
            {isZh ? 'Agent 技能中心 (Skills)' : 'Agent Skill Hub'}
          </h1>
          <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800">
            agentskills.io
          </span>
          {storageStatus && (
            <span className="px-2.5 py-0.5 text-xs font-medium rounded-full bg-subtle text-secondary border border-light">
              {storageStatus.driver === 's3' ? (isZh ? 'S3 存储就绪' : 'S3 Ready') : (isZh ? '本地存储' : 'Local Storage')}
            </span>
          )}
        </div>
        <p className="ui-meta mt-2 max-w-3xl leading-relaxed">
          {isZh
            ? '标准化智能体 SOP 作业包体系，支持线上代码审查、直连高速下载归档与一键接入 Claude Code、Cursor、OpenCode 等客户端。'
            : 'Standardized Agent SOP packages with online review, direct downloads, and seamless client integration.'}
        </p>
      </div>
      <div className="flex items-center gap-3 shrink-0">
        <button onClick={onOpenGuide} className="ui-btn-secondary shadow-2xs">
          <BookOpen className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          <span>{isZh ? '客户端接入指南' : 'Client Guide'}</span>
        </button>
        <button onClick={onOpenCreate} className="ui-btn bg-amber-600 hover:bg-amber-700 text-white shadow-2xs">
          <Plus className="w-4 h-4" />
          <span>{isZh ? '新建技能' : 'New Skill'}</span>
        </button>
      </div>
    </div>
  );
}

export function SkillHubStats({ isZh, skills, storageStatus }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-3 gap-5 p-6 rounded-2xl border border-light bg-surface shadow-xs">
      <div className="flex items-center gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400 border border-amber-200/60 dark:border-amber-800/60 flex items-center justify-center shrink-0 shadow-2xs">
          <Workflow className="w-6 h-6" />
        </div>
        <div>
          <div className="ui-meta">{isZh ? '已挂载 SOP 技能' : 'Available SOP Skills'}</div>
          <div className="text-xl font-bold font-mono tabular-nums text-primary mt-0.5">
            {skills.filter(s => s.enabled).length} <span className="ui-meta font-normal">/ 共 {skills.length} 项</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 border-t md:border-t-0 md:border-l border-light pt-4 md:pt-0 md:pl-6">
        <div className="w-12 h-12 rounded-2xl bg-brand-selected text-brand-active border border-brand/25 flex items-center justify-center shrink-0 shadow-2xs">
          <ShieldCheck className="w-6 h-6" />
        </div>
        <div>
          <div className="ui-meta">{isZh ? '标准三阶段渐进加载' : 'Progressive Loading'}</div>
          <div className="text-xs font-semibold text-primary mt-1 flex items-center gap-1.5 font-mono">
            <span className="px-1.5 py-0.5 rounded bg-subtle text-xs">L1 检索</span>
            <ArrowRight className="w-3 h-3 text-secondary" />
            <span className="px-1.5 py-0.5 rounded bg-subtle text-xs">L2 SOP</span>
            <ArrowRight className="w-3 h-3 text-secondary" />
            <span className="px-1.5 py-0.5 rounded bg-subtle text-xs">L3 执行</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-4 border-t md:border-t-0 md:border-l border-light pt-4 md:pt-0 md:pl-6">
        <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200/60 dark:border-emerald-800/60 flex items-center justify-center shrink-0 shadow-2xs">
          <HardDrive className="w-6 h-6" />
        </div>
        <div>
          <div className="ui-meta">{isZh ? 'ZIP 产物归档存储' : 'Bundle Storage'}</div>
          <div className="text-xs font-medium text-primary mt-1 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block animate-pulse"></span>
            <span>{storageStatus?.driver === 's3' ? (isZh ? 'S3 对象存储集群' : 'S3 Object Storage') : (isZh ? '本地高速持久存储' : 'Local Fast Storage')}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SkillHubFilterBar({ categories, isZh, searchQuery, selectedCategory, setSearchQuery, setSelectedCategory }) {
  return (
    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 bg-surface p-2.5 rounded-2xl border border-light shadow-2xs">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0 scrollbar-none px-1">
        {categories.map(cat => {
          const Icon = cat.icon;
          const active = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl whitespace-nowrap transition-all cursor-pointer ${
                active ? 'bg-amber-600 text-white shadow-xs' : 'text-secondary hover:bg-subtle hover:text-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>
      <div className="relative min-w-[260px] px-1">
        <Search className="w-4 h-4 text-secondary absolute left-3.5 top-2.5" />
        <input
          type="text"
          placeholder={isZh ? '搜索技能名称或适用工具...' : 'Search skill name or tool...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-light bg-subtle text-primary placeholder-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/35 focus:border-amber-500 transition-colors"
        />
      </div>
    </div>
  );
}

export function SkillHubList({ loading, skills, filteredSkills, isZh, cardProps }) {
  if (loading && skills.length === 0) {
    return (
      <div className="p-16 text-center bg-surface rounded-2xl border border-light">
        <RefreshCw className="w-8 h-8 text-brand-active mx-auto mb-3 animate-spin" />
        <p className="text-sm font-semibold text-primary">{isZh ? '正在加载 Agent 技能…' : 'Loading Agent Skills…'}</p>
      </div>
    );
  }
  if (filteredSkills.length === 0) {
    return (
      <div className="p-16 text-center bg-surface rounded-2xl border border-dashed border-light">
        <Sparkles className="w-10 h-10 text-secondary/40 mx-auto mb-3" />
        <p className="text-sm font-semibold text-primary">{isZh ? '未找到匹配的 Agent 技能' : 'No matching Agent Skills found'}</p>
        <p className="ui-meta mt-1">{isZh ? '可在上方切换分类筛选或点击「新建技能」添加' : 'Switch category filters above or click "New Skill" to add one'}</p>
      </div>
    );
  }
  return <SkillCards filteredSkills={filteredSkills} isZh={isZh} {...cardProps} />;
}
