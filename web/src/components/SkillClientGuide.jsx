import { X, Terminal } from 'lucide-react';
import useModalA11y from '../hooks/useModalA11y';
import { SkillClientGuideContent, SkillDecoupledBanner } from './SkillClientGuideTabs';

const CLIENT_TABS = [
  { id: 'claude-code', label: 'Claude Code' },
  { id: 'opencode', label: 'OpenCode' },
  { id: 'codex', label: 'Codex / OpenAI SDK' },
  { id: 'cursor', label: 'Cursor / Cline' },
];

export default function SkillClientGuide({
  activeClientTab, copiedKey, handleCopyText, isZh, origin, selectedSkillForGuide, setActiveClientTab,
  setClientGuideModalOpen
}) {
  useModalA11y(true, () => setClientGuideModalOpen(false));
  const currentId = selectedSkillForGuide?.id || 'git-workflow';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
      onClick={(e) => e.target === e.currentTarget && setClientGuideModalOpen(false)}
    >
      <div role="dialog" aria-modal="true" aria-labelledby="skill-client-guide-title-1" className="bg-surface rounded-xl shadow-2xl border border-light max-w-2xl w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between pb-3 border-b border-light">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-linear-to-br from-amber-500 to-orange-600 text-white rounded-lg">
              <Terminal className="w-5 h-5" />
            </div>
            <div>
              <h3 id="skill-client-guide-title-1" className="text-base font-bold text-primary">
                {isZh ? '智能体客户端接入示例' : 'Agent Client Integration Examples'}
              </h3>
              <p className="ui-meta">
                {selectedSkillForGuide
                  ? (isZh ? `将 [${selectedSkillForGuide.name}] 导入您的 Agent 编程环境` : `Import [${selectedSkillForGuide.name}] into your Agent environment`)
                  : (isZh ? '将 Agent Skills 规范集成到各大主流智能体客户端' : 'Integrate Agent Skills standards into major AI clients')}
              </p>
            </div>
          </div>
          <button onClick={() => setClientGuideModalOpen(false)} className="ui-icon-btn">
            <X className="w-5 h-5" />
          </button>
        </div>

        <SkillDecoupledBanner currentId={currentId} isZh={isZh} />

        <div className="flex items-center gap-2 border-b border-light pb-2">
          {CLIENT_TABS.map(c => (
            <button
              key={c.id}
              onClick={() => setActiveClientTab(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors ${activeClientTab === c.id ? 'bg-amber-600 text-white' : 'text-secondary hover:bg-subtle'}`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <SkillClientGuideContent activeClientTab={activeClientTab} currentId={currentId} origin={origin} copiedKey={copiedKey} handleCopyText={handleCopyText} isZh={isZh} />

        <div className="flex justify-end pt-2 border-t border-light">
          <button onClick={() => setClientGuideModalOpen(false)} className="ui-btn-secondary ui-btn-sm">
            {isZh ? '关闭' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
