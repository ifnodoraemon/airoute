import { FileText, Trash2, Pencil, Play, Terminal, DownloadCloud, GitBranch, Bug, Globe, Lock } from 'lucide-react';

function SkillCardIcon({ id }) {
  if (id === 'git-workflow') return <GitBranch className="w-5 h-5" />;
  if (id === 'test-driven-development') return <Bug className="w-5 h-5" />;
  if (id === 'browser-automation') return <Globe className="w-5 h-5" />;
  return <Lock className="w-5 h-5" />;
}

function SkillCardHeader({ skill, isToggling, isZh, handleToggleSkill }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-3">
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <div className="w-10 h-10 rounded-xl bg-brand-selected text-brand-active border border-brand/25 flex items-center justify-center shrink-0">
          <SkillCardIcon id={skill.id} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-primary truncate">{skill.name}</h3>
            <span className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-subtle text-secondary shrink-0">
              v{skill.version || '1.0.0'}
            </span>
          </div>
          <div className="ui-meta font-mono truncate mt-0.5">{skill.id}</div>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={!!skill.enabled}
        aria-label={skill.name}
        onClick={() => handleToggleSkill(skill.id, skill.enabled)}
        disabled={isToggling}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${skill.enabled ? 'bg-brand' : 'bg-light'}`}
        title={skill.enabled ? (isZh ? '点击禁用' : 'Click to disable') : (isZh ? '点击启用' : 'Click to enable')}
      >
        <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${skill.enabled ? 'translate-x-4' : 'translate-x-0'}`} />
      </button>
    </div>
  );
}

function SkillCardFooter({
  skill, isCustom, isZh, handleDeleteSkill, setClientGuideModalOpen, setCreateModalOpen,
  setEditingSkillId, setManifestSkill, setManifestTab, setNewSkill, setSelectedSkillForGuide, setTestModalSkill,
}) {
  return (
    <div className="pt-3 border-t border-light flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 flex-wrap">
        <a
          href={`/api/v1/skills/${skill.id}/download`}
          download={`${skill.id}.zip`}
          className="ui-btn-secondary ui-btn-sm"
          title={isZh ? '直接下载 .zip 压缩包' : 'Direct download .zip archive'}
        >
          <DownloadCloud className="w-3.5 h-3.5" />
          <span>{isZh ? '下载 .zip' : 'Download .zip'}</span>
        </a>
        <button type="button" onClick={() => { setManifestSkill(skill); setManifestTab('skill_md'); }} className="ui-btn-secondary ui-btn-sm">
          <FileText className="w-3.5 h-3.5" />
          <span>{isZh ? '查看 SOP' : 'View SOP'}</span>
        </button>
        <button type="button" onClick={() => { setSelectedSkillForGuide(skill); setClientGuideModalOpen(true); }} className="ui-btn-secondary ui-btn-sm">
          <Terminal className="w-3.5 h-3.5" />
          <span>{isZh ? '接入' : 'Connect'}</span>
        </button>
        <button
          type="button"
          title={isZh ? '编辑技能' : 'Edit skill'}
          aria-label={isZh ? '编辑技能' : 'Edit skill'}
          onClick={() => { setEditingSkillId(skill.id); setNewSkill({ ...skill, tools: (skill.tools || []).join(', ') }); setCreateModalOpen(true); }}
          className="ui-icon-btn"
        >
          <Pencil className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => setTestModalSkill(skill)} className="ui-btn-primary ui-btn-sm">
          <Play className="w-3 h-3" />
          <span>{isZh ? '模型实测' : 'Model test'}</span>
        </button>
      </div>
      {isCustom && (
        <button type="button" onClick={() => handleDeleteSkill(skill.id)} className="ui-icon-btn hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40" title={isZh ? '删除自定义技能' : 'Delete custom skill'}>
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}

function SkillCard({ skill, isToggling, isZh, handleToggleSkill, ...rest }) {
  const isCustom = skill.id.startsWith('skill_') || skill.id.startsWith('custom_');
  return (
    <div className={`ui-card flex flex-col justify-between p-5 transition-colors ${skill.enabled ? 'hover:border-brand/30' : 'bg-subtle/40 opacity-75'}`}>
      <div>
        <SkillCardHeader skill={skill} isToggling={isToggling} isZh={isZh} handleToggleSkill={handleToggleSkill} />
        <p className="text-xs text-secondary leading-relaxed line-clamp-2 mb-3.5 min-h-[38px]">{skill.description}</p>
        {skill.tools && skill.tools.length > 0 && (
          <div className="flex items-center gap-1.5 flex-wrap mb-4 text-xs">
            <span className="ui-meta mr-0.5">{isZh ? '工具集:' : 'Tools:'}</span>
            {skill.tools.slice(0, 5).map(t => (
              <span key={t} className="px-2 py-0.5 font-mono text-[11px] bg-subtle text-primary rounded-md border border-light">{t}</span>
            ))}
            {skill.tools.length > 5 && <span className="ui-meta font-mono">+{skill.tools.length - 5}</span>}
          </div>
        )}
      </div>
      <SkillCardFooter skill={skill} isCustom={isCustom} isZh={isZh} {...rest} />
    </div>
  );
}

export default function SkillCards({
  filteredSkills, handleDeleteSkill, handleToggleSkill, isZh, setClientGuideModalOpen, setCreateModalOpen,
  setEditingSkillId, setManifestSkill, setManifestTab, setNewSkill, setSelectedSkillForGuide,
  setTestModalSkill, togglingSkill
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {filteredSkills.map(skill => (
        <SkillCard
          key={skill.id}
          skill={skill}
          isToggling={!!togglingSkill[skill.id]}
          isZh={isZh}
          handleToggleSkill={handleToggleSkill}
          handleDeleteSkill={handleDeleteSkill}
          setClientGuideModalOpen={setClientGuideModalOpen}
          setCreateModalOpen={setCreateModalOpen}
          setEditingSkillId={setEditingSkillId}
          setManifestSkill={setManifestSkill}
          setManifestTab={setManifestTab}
          setNewSkill={setNewSkill}
          setSelectedSkillForGuide={setSelectedSkillForGuide}
          setTestModalSkill={setTestModalSkill}
        />
      ))}
    </div>
  );
}
