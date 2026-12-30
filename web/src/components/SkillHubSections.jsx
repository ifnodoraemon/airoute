import { Sparkles, RefreshCw, BookOpen, Plus, Search, ShieldCheck, Workflow, ArrowRight, HardDrive } from 'lucide-react';
import SkillCards from './SkillCards';

export function SkillHubHeader({ isZh, storageStatus, onOpenGuide, onOpenCreate }) {
  return (
    <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div>
        <div className="flex flex-wrap items-center gap-2.5">
          <h1 className="ui-page-title">{isZh ? 'Agent 技能中心' : 'Agent Skill Hub'}</h1>
          <span className="px-2 py-0.5 text-[11px] font-mono font-medium rounded-md bg-brand-selected text-brand-active border border-brand/25">
            agentskills.io
          </span>
          {storageStatus && (
            <span className="px-2 py-0.5 text-[11px] font-medium rounded-md bg-subtle text-secondary border border-light">
              {storageStatus.driver === 's3' ? (isZh ? 'S3 存储就绪' : 'S3 Ready') : (isZh ? '本地存储' : 'Local Storage')}
            </span>
          )}
        </div>
        <p className="ui-page-subtitle max-w-3xl">
          {isZh
            ? '标准化智能体 SOP 作业包，支持线上查看、直接下载归档与一键接入 Claude Code、Cursor、OpenCode 等客户端。'
            : 'Standardized Agent SOP packages with online review, direct downloads, and client integration.'}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button type="button" onClick={onOpenGuide} className="ui-btn-secondary">
          <BookOpen className="w-3.5 h-3.5 text-secondary" />
          <span>{isZh ? '客户端接入指南' : 'Client Guide'}</span>
        </button>
        <button type="button" onClick={onOpenCreate} className="ui-btn-primary">
          <Plus className="w-3.5 h-3.5" />
          <span>{isZh ? '新建技能' : 'New Skill'}</span>
        </button>
      </div>
    </div>
  );
}

function SkillStatCell({ icon: Icon, label, children }) {
  return (
    <div className="flex items-center gap-3.5 p-4 min-w-0">
      <div className="w-9 h-9 rounded-lg bg-subtle text-secondary border border-light flex items-center justify-center shrink-0">
        <Icon className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <div className="ui-meta font-medium">{label}</div>
        <div className="mt-0.5 flex items-center gap-2">{children}</div>
      </div>
    </div>
  );
}

export function SkillHubStats({ isZh, skills, storageStatus }) {
  return (
    <section className="ui-card grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-light overflow-hidden">
      <SkillStatCell icon={Workflow} label={isZh ? '已挂载 SOP 技能' : 'Available SOP Skills'}>
        <span className="text-base font-semibold font-mono tabular-nums text-primary">
          {skills.filter(s => s.enabled).length}
        </span>
        <span className="ui-meta">/ {skills.length} {isZh ? '项' : 'total'}</span>
      </SkillStatCell>
      <SkillStatCell icon={ShieldCheck} label={isZh ? '标准三阶段渐进加载' : 'Progressive Loading'}>
        <span className="text-xs font-medium text-primary flex items-center gap-1.5 font-mono">
          <span className="px-1.5 py-0.5 rounded bg-subtle text-[11px]">L1 检索</span>
          <ArrowRight className="w-3 h-3 text-secondary" />
          <span className="px-1.5 py-0.5 rounded bg-subtle text-[11px]">L2 SOP</span>
          <ArrowRight className="w-3 h-3 text-secondary" />
          <span className="px-1.5 py-0.5 rounded bg-subtle text-[11px]">L3 执行</span>
        </span>
      </SkillStatCell>
      <SkillStatCell icon={HardDrive} label={isZh ? 'ZIP 产物归档存储' : 'Bundle Storage'}>
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block" />
        <span className="text-xs font-medium text-primary truncate">
          {storageStatus?.driver === 's3' ? (isZh ? 'S3 对象存储集群' : 'S3 Object Storage') : (isZh ? '本地高速持久存储' : 'Local Fast Storage')}
        </span>
      </SkillStatCell>
    </section>
  );
}

export function SkillHubFilterBar({ categories, isZh, searchQuery, selectedCategory, setSearchQuery, setSelectedCategory }) {
  return (
    <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 bg-surface p-2.5 rounded-xl border border-light">
      <div className="flex items-center gap-1 overflow-x-auto pb-1 md:pb-0 px-1">
        {categories.map(cat => {
          const Icon = cat.icon;
          const active = selectedCategory === cat.id;
          return (
            <button
              type="button"
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                active ? 'bg-brand text-white shadow-xs' : 'text-secondary hover:bg-subtle hover:text-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{cat.label}</span>
            </button>
          );
        })}
      </div>
      <div className="relative md:w-64 shrink-0">
        <Search className="w-3.5 h-3.5 text-secondary absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          placeholder={isZh ? '搜索技能名称或适用工具...' : 'Search skill name or tool...'}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="ui-field ui-field-sm pl-8 w-full"
        />
      </div>
    </div>
  );
}

export function SkillHubList({ loading, skills, filteredSkills, isZh, cardProps }) {
  if (loading && skills.length === 0) {
    return (
      <div className="ui-card p-16 text-center">
        <RefreshCw className="w-7 h-7 text-brand-active mx-auto mb-3 animate-spin" />
        <p className="text-sm font-semibold text-primary">{isZh ? '正在加载 Agent 技能…' : 'Loading Agent Skills…'}</p>
      </div>
    );
  }
  if (filteredSkills.length === 0) {
    return (
      <div className="ui-card border-dashed p-16 text-center">
        <Sparkles className="w-9 h-9 text-secondary/40 mx-auto mb-3" />
        <p className="text-sm font-semibold text-primary">{isZh ? '未找到匹配的 Agent 技能' : 'No matching Agent Skills found'}</p>
        <p className="ui-meta mt-1">{isZh ? '可在上方切换分类筛选或点击「新建技能」添加' : 'Switch category filters above or click "New Skill" to add one'}</p>
      </div>
    );
  }
  return <SkillCards filteredSkills={filteredSkills} isZh={isZh} {...cardProps} />;
}
