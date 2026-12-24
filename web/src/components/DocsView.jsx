import { useEffect, useRef, useState } from 'react';
import { Code, Image as ImageIcon, Layers, Server, Shield, Sliders, Sparkles, Terminal } from 'lucide-react';
import { getGatewayOrigin, copyToClipboard as crossOriginCopy } from '../config';
import { DocsArchitectureSection, DocsPhilosophySection } from './docs/DocsArchitectureSections';
import {
  DocsAdvancedSection,
  DocsClaudeSection,
  DocsMultimodalSection,
  DocsQuickstartSection,
} from './docs/DocsIntegrationSections';

const DOC_NAV = [
  { id: 'architecture', icon: Shield, zh: '核心架构与高可用', en: 'Architecture & HA' },
  { id: 'philosophy', icon: Sparkles, zh: '产品哲学：少即是多', en: 'Philosophy' },
  { id: 'quickstart', icon: Code, zh: 'OpenAI SDK 接入', en: 'OpenAI SDK Quickstart' },
  { id: 'claude', icon: Terminal, zh: 'Claude Messages API', en: 'Claude Messages API' },
  { id: 'multimodal', icon: ImageIcon, zh: '多模态接口规范', en: 'Multimodal Endpoints' },
  { id: 'cascading', icon: Layers, zh: '级联模型映射语法', en: 'Cascading Mapping' },
  { id: 'rerank', icon: Sliders, zh: 'Rerank 检索重排', en: 'Rerank API Guide' },
  { id: 'deploy', icon: Server, zh: '高可用集群部署', en: 'Cluster Deployment' },
];

function DocsSidebar({ docsSection, onSelectSection, isZh }) {
  return (
    <nav aria-label={isZh ? '文档目录' : 'Documentation navigation'} className="ui-card p-3 space-y-1 h-fit">
      <span className={`px-3 mb-2 block text-[11px] font-medium text-secondary ${isZh ? '' : 'uppercase tracking-wider text-[10px]'}`}>
        {isZh ? '接入与规范文档' : 'Documentation'}
      </span>
      {DOC_NAV.map(({ id, icon: Icon, zh, en }) => {
        const active = docsSection === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelectSection(id)}
            className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              active
                ? 'bg-brand-selected text-brand-active font-semibold shadow-[inset_2px_0_0_var(--brand-primary)]'
                : 'text-secondary hover:bg-subtle hover:text-primary'
            }`}
          >
            <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-brand-active' : 'text-secondary'}`} />
            <span className="truncate">{isZh ? zh : en}</span>
          </button>
        );
      })}
    </nav>
  );
}

function DocsSectionContent({ docsSection, docOrigin, docBaseUrl, copiedKey, onCopy, isZh }) {
  return (
    <div className="md:col-span-3 ui-card p-6 sm:p-8 space-y-6 min-w-0">
      {docsSection === 'architecture' && <DocsArchitectureSection isZh={isZh} />}
      {docsSection === 'philosophy' && <DocsPhilosophySection isZh={isZh} />}
      {docsSection === 'quickstart' && (
        <DocsQuickstartSection docBaseUrl={docBaseUrl} copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} />
      )}
      {docsSection === 'claude' && (
        <DocsClaudeSection docOrigin={docOrigin} copiedKey={copiedKey} onCopy={onCopy} isZh={isZh} />
      )}
      {docsSection === 'multimodal' && <DocsMultimodalSection isZh={isZh} />}
      {(docsSection === 'cascading' || docsSection === 'rerank' || docsSection === 'deploy') && (
        <DocsAdvancedSection
          section={docsSection}
          docOrigin={docOrigin}
          copiedKey={copiedKey}
          onCopy={onCopy}
          isZh={isZh}
        />
      )}
    </div>
  );
}

export default function DocsView({ showToast, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const [docsSection, setDocsSection] = useState('architecture');
  const [copiedKey, setCopiedKey] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => () => clearTimeout(copyTimerRef.current), []);

  const docOrigin = getGatewayOrigin();
  const docBaseUrl = `${docOrigin}/v1`;

  const handleCopy = async (text, key) => {
    await crossOriginCopy(text);
    setCopiedKey(key || 'code');
    clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedKey(''), 2200);
    showToast?.(isZh ? '代码已复制到剪贴板' : 'Code copied to clipboard', 'success');
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
      <DocsSidebar docsSection={docsSection} onSelectSection={setDocsSection} isZh={isZh} />
      <DocsSectionContent
        docsSection={docsSection}
        docOrigin={docOrigin}
        docBaseUrl={docBaseUrl}
        copiedKey={copiedKey}
        onCopy={handleCopy}
        isZh={isZh}
      />
    </div>
  );
}
