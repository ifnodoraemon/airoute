import { FileText, Check, Copy, X, Terminal, Code2, DownloadCloud, FolderTree } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import {
  SkillManifestBundleTreeTab,
  SkillManifestMetadataTab,
  SkillManifestSkillMdTab,
} from './SkillManifestTabs';

function SkillManifestHeader({ isZh, manifestSkill, setClientGuideModalOpen, setManifestSkill, setSelectedSkillForGuide }) {
  return (
    <div className="flex items-center justify-between pb-3 border-b border-light">
      <div className="flex items-center gap-2.5">
        <div className="p-2 bg-amber-100 dark:bg-amber-900/50 text-amber-600 dark:text-amber-400 rounded-lg">
          <FileText className="w-5 h-5" />
        </div>
        <div>
          <h3 id="skill-manifest-modal-title-1" className="text-base font-bold text-primary flex items-center gap-2">
            {manifestSkill.name}
            <span className="text-xs font-mono font-normal text-amber-600 bg-amber-50 dark:bg-amber-950/60 px-1.5 py-0.5 rounded-sm border border-amber-200 dark:border-amber-800">
              {manifestSkill.id}
            </span>
          </h3>
          <p className="ui-meta">
            {isZh ? '遵循 agentskills.io 开放标准的智能体 SOP 标准包与元数据契约' : 'Standard SOP package and metadata contract adhering to agentskills.io'}
          </p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        <a
          href={`/api/v1/skills/${manifestSkill.id}/download`}
          download={`${manifestSkill.id}.zip`}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors shadow-sm"
          title={isZh ? '下载包含 SKILL.md 与脚本的 agentskills.io 标准 ZIP 压缩包' : 'Download standard ZIP package containing SKILL.md and scripts'}
        >
          <DownloadCloud className="w-3.5 h-3.5" />
          <span>{isZh ? '下载 .zip 包' : 'Download .zip'}</span>
        </a>
        <button
          onClick={() => { setSelectedSkillForGuide(manifestSkill); setClientGuideModalOpen(true); }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-active bg-brand-selected border border-[#355CFF]/30 dark:border-[#91A7FF]/30 rounded-lg hover:bg-[#E0E7FF] dark:hover:bg-[#2e3a5e] transition-colors"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>{isZh ? '接入客户端' : 'Connect Client'}</span>
        </button>
        <button onClick={() => setManifestSkill(null)} className="ui-icon-btn">
          <X className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

function SkillManifestTabBar({ copiedKey, handleCopyText, isZh, manifestSkill, manifestTab, setManifestTab }) {
  const btnCls = (id) => `flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${manifestTab === id ? 'bg-amber-600 text-white shadow-sm' : 'text-secondary hover:bg-subtle'}`;
  return (
    <div className="flex items-center justify-between border-b border-light pb-2">
      <div className="flex items-center gap-2">
        <button onClick={() => setManifestTab('skill_md')} className={btnCls('skill_md')}>
          <FileText className="w-3.5 h-3.5" />
          <span>{isZh ? 'SKILL.md (纯净 SOP)' : 'SKILL.md (Pure SOP)'}</span>
        </button>
        <button onClick={() => setManifestTab('bundle_tree')} className={btnCls('bundle_tree')}>
          <FolderTree className="w-3.5 h-3.5" />
          <span>{isZh ? '归档包目录树 (ZIP Tree)' : 'Archive Tree (ZIP Tree)'}</span>
        </button>
        <button onClick={() => setManifestTab('metadata')} className={btnCls('metadata')}>
          <Code2 className="w-3.5 h-3.5" />
          <span>metadata.json</span>
        </button>
      </div>
      {manifestTab === 'skill_md' && (
        <button onClick={() => handleCopyText(manifestSkill.manifest, 'manifest-full')} className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium bg-subtle text-primary rounded-lg hover:bg-light transition-colors">
          {copiedKey === 'manifest-full' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copiedKey === 'manifest-full' ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制 SOP' : 'Copy SOP')}</span>
        </button>
      )}
    </div>
  );
}

export default function SkillManifestModal({
  copiedKey, handleCopyText, isZh, manifestSkill, manifestTab, origin, setClientGuideModalOpen,
  setManifestSkill, setManifestTab, setSelectedSkillForGuide, storageStatus
}) {
  useModalA11y(true, () => setManifestSkill(null));
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && setManifestSkill(null)}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="skill-manifest-modal-title-1" className="bg-surface rounded-xl shadow-2xl border border-light max-w-3xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <SkillManifestHeader isZh={isZh} manifestSkill={manifestSkill} setClientGuideModalOpen={setClientGuideModalOpen} setManifestSkill={setManifestSkill} setSelectedSkillForGuide={setSelectedSkillForGuide} />
        <SkillManifestTabBar copiedKey={copiedKey} handleCopyText={handleCopyText} isZh={isZh} manifestSkill={manifestSkill} manifestTab={manifestTab} setManifestTab={setManifestTab} />
        {manifestTab === 'skill_md' && <SkillManifestSkillMdTab manifestSkill={manifestSkill} isZh={isZh} />}
        {manifestTab === 'bundle_tree' && <SkillManifestBundleTreeTab manifestSkill={manifestSkill} storageStatus={storageStatus} origin={origin} copiedKey={copiedKey} handleCopyText={handleCopyText} isZh={isZh} />}
        {manifestTab === 'metadata' && <SkillManifestMetadataTab manifestSkill={manifestSkill} storageStatus={storageStatus} copiedKey={copiedKey} handleCopyText={handleCopyText} isZh={isZh} />}
        <div className="flex justify-end pt-2 border-t border-light">
          <button onClick={() => setManifestSkill(null)} className="ui-btn-secondary ui-btn-sm">
            {isZh ? '关闭' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
