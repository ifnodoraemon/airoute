import useSkillActions from '../hooks/useSkillActions';
import useSkillState from '../hooks/useSkillState';
import SkillClientGuide from './SkillClientGuide';
import SkillManifestModal from './SkillManifestModal';
import SkillCreateModal from './SkillCreateModal';
import SkillTrialModal from './SkillTrialModal';
import { Workflow, GitBranch, Bug, Globe, Lock } from 'lucide-react';
import { SkillHubFilterBar, SkillHubHeader, SkillHubList, SkillHubStats } from './SkillHubSections';

function filterSkills(skills, selectedCategory, searchQuery) {
  return skills.filter(s => {
    if (selectedCategory !== 'all' && s.category !== selectedCategory) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return s.name?.toLowerCase().includes(q)
      || s.id?.toLowerCase().includes(q)
      || s.description?.toLowerCase().includes(q)
      || s.tools?.some(t => t.toLowerCase().includes(q));
  });
}

export default function SkillHubView({ adminFetch, onCopy, onTrial, showToast, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const state = useSkillState({});
  const actions = useSkillActions({
    adminFetch, editingSkillId: state.editingSkillId, isZh, newSkill: state.newSkill, onCopy,
    savingSkill: state.savingSkill, setCopiedKey: state.setCopiedKey,
    setCreateModalOpen: state.setCreateModalOpen, setLoading: state.setLoading,
    setNewSkill: state.setNewSkill, setSavingSkill: state.setSavingSkill,
    setSkills: state.setSkills, setStorageStatus: state.setStorageStatus,
    setTogglingSkill: state.setTogglingSkill, showToast,
  });
  const categories = [
    { id: 'all', label: isZh ? '全部技能' : 'All Skills', icon: Workflow },
    { id: 'dev', label: isZh ? '研发工程' : 'Dev Engineering', icon: GitBranch },
    { id: 'test', label: isZh ? '质量保障 (TDD)' : 'QA & TDD', icon: Bug },
    { id: 'automation', label: isZh ? '端到端自动化' : 'E2E Automation', icon: Globe },
    { id: 'security', label: isZh ? '代码安全审计' : 'Security Audit', icon: Lock },
  ];
  const filteredSkills = filterSkills(state.skills, state.selectedCategory, state.searchQuery);
  const openCreate = () => {
    state.setEditingSkillId('');
    state.setNewSkill({ id: '', name: '', category: 'dev', description: '', author: 'Community Standard', version: '1.0.0', loading_mode: 'lazy', tools: '', manifest: '' });
    state.setCreateModalOpen(true);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      <SkillHubHeader isZh={isZh} storageStatus={state.storageStatus} onOpenGuide={() => { state.setSelectedSkillForGuide(null); state.setClientGuideModalOpen(true); }} onOpenCreate={openCreate} />
      <SkillHubStats isZh={isZh} skills={state.skills} storageStatus={state.storageStatus} />
      <SkillHubFilterBar categories={categories} isZh={isZh} searchQuery={state.searchQuery} selectedCategory={state.selectedCategory} setSearchQuery={state.setSearchQuery} setSelectedCategory={state.setSelectedCategory} />
      <SkillHubList loading={state.loading} skills={state.skills} filteredSkills={filteredSkills} isZh={isZh} cardProps={{ ...state, ...actions }} />
      {state.clientGuideModalOpen && <SkillClientGuide {...state} handleCopyText={actions.handleCopyText} isZh={isZh} />}
      {state.manifestSkill && <SkillManifestModal {...state} handleCopyText={actions.handleCopyText} isZh={isZh} />}
      {state.testModalSkill && <SkillTrialModal skill={state.testModalSkill} lang={lang} onClose={() => state.setTestModalSkill(null)} onTrial={onTrial} />}
      {state.createModalOpen && <SkillCreateModal {...state} handleCreateSkill={actions.handleCreateSkill} isZh={isZh} />}
    </div>
  );
}
