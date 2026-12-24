import { Sparkles, Terminal, Copy, Check, Play, RefreshCw } from 'lucide-react';
import { SNIPPET_TABS } from './onboardingSnippets';

function ProbeResultBanner({ testResult, isZh }) {
  if (!testResult) return null;
  const tone = testResult.success
    ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800'
    : 'bg-rose-50 dark:bg-rose-950/60 text-rose-800 dark:text-rose-200 border-rose-200 dark:border-rose-800';
  return (
    <div className={`mt-2 p-3 rounded-lg text-xs font-mono border ${tone}`}>
      <div className="flex items-center justify-between font-semibold">
        <span>
          {testResult.success
            ? isZh ? '握手成功' : 'Handshake Successful'
            : isZh ? '探测返回异常' : 'Handshake Error'}
        </span>
        <span className="text-xs font-mono tabular-nums">
          {isZh ? '耗时' : 'Latency'}: {testResult.latency} ms
        </span>
      </div>
      <div className="mt-1 text-xs truncate">
        {testResult.success ? testResult.text : testResult.error}
      </div>
    </div>
  );
}

function ProbeSnippetToolbar({ snippetTab, setSnippetTab, copiedKey, onCopy, activeCode, isZh }) {
  return (
    <div className="flex items-center justify-between pb-2 border-b border-light">
      <div className="flex items-center space-x-1.5">
        {SNIPPET_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSnippetTab(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
              snippetTab === tab.id
                ? 'bg-brand text-white shadow-sm'
                : 'text-secondary hover:bg-subtle hover:text-primary'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <button
        type="button"
        onClick={() => onCopy(activeCode, snippetTab)}
        className="px-2.5 py-1 bg-subtle hover:bg-subtle/80 text-primary border border-light rounded-lg text-xs font-medium flex items-center space-x-1 transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      >
        {copiedKey === snippetTab ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
        <span>{copiedKey === snippetTab ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制代码' : 'Copy Code')}</span>
      </button>
    </div>
  );
}

function ProbeHandshakeCard({ isZh, onTestProbe, testingPing, canProbe, testResult }) {
  return (
    <div className="p-4 bg-subtle/60 border border-light rounded-xl space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className="font-semibold text-xs text-primary flex items-center space-x-1.5">
            <Sparkles className="w-3.5 h-3.5 text-brand-active" />
            <span>{isZh ? '在线握手探测 (Live Handshake Probe)' : 'Live Handshake Probe'}</span>
          </span>
          <p className="ui-meta mt-0.5">
            {isZh
              ? '从浏览器直接发送首次轻量请求，实时校验网关连通度与首字时延'
              : 'Send lightweight probe directly from the browser to verify gateway connectivity and latency'}
          </p>
        </div>

        <button
          type="button"
          onClick={onTestProbe}
          disabled={testingPing || !canProbe}
          className="px-3.5 py-1.5 bg-brand hover:bg-brand-hover text-white rounded-lg text-xs font-medium transition flex items-center space-x-1.5 shrink-0 shadow-sm cursor-pointer disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        >
          {testingPing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
          <span>{testingPing ? (isZh ? '探测中...' : 'Probing...') : (isZh ? '立即测试握手' : 'Test Handshake')}</span>
        </button>
      </div>

      <ProbeResultBanner testResult={testResult} isZh={isZh} />
    </div>
  );
}

function ProbeStepFooter({ isZh, onBack, onNavigateToPlayground, selectedModel, onFinish }) {
  return (
    <div className="flex items-center justify-between pt-2">
      <button
        type="button"
        onClick={onBack}
        className="px-4 py-2 bg-subtle hover:bg-subtle/80 text-primary border border-light rounded-lg text-xs font-medium transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
      >
        {isZh ? '上一步' : 'Back'}
      </button>

      <div className="flex items-center space-x-2">
        <button
          type="button"
          onClick={() => onFinish(() => onNavigateToPlayground?.(selectedModel))}
          className="px-4 py-2 bg-subtle hover:bg-subtle/80 text-primary border border-light rounded-lg text-xs font-medium transition flex items-center space-x-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35"
        >
          <Terminal className="w-3.5 h-3.5" />
          <span>{isZh ? '前往调试演练场 →' : 'Go to Playground →'}</span>
        </button>

        <button
          type="button"
          onClick={() => onFinish()}
          className="ui-btn-primary"
        >
          {isZh ? '完成向导' : 'Finish Wizard'}
        </button>
      </div>
    </div>
  );
}

export default function OnboardingProbeStep({
  isZh,
  snippets,
  snippetTab,
  setSnippetTab,
  copiedKey,
  onCopy,
  onTestProbe,
  testingPing,
  canProbe,
  testResult,
  selectedModel,
  onBack,
  onNavigateToPlayground,
  onFinish,
}) {
  const activeCode = snippets[snippetTab] ?? snippets.claude;

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      <ProbeSnippetToolbar
        snippetTab={snippetTab}
        setSnippetTab={setSnippetTab}
        copiedKey={copiedKey}
        onCopy={onCopy}
        activeCode={activeCode}
        isZh={isZh}
      />

      <pre className="p-4 bg-code-bg text-code-text rounded-xl text-xs font-mono overflow-x-auto max-h-56 leading-relaxed">
        {activeCode}
      </pre>

      <ProbeHandshakeCard
        isZh={isZh}
        onTestProbe={onTestProbe}
        testingPing={testingPing}
        canProbe={canProbe}
        testResult={testResult}
      />

      <ProbeStepFooter
        isZh={isZh}
        onBack={onBack}
        onNavigateToPlayground={onNavigateToPlayground}
        selectedModel={selectedModel}
        onFinish={onFinish}
      />
    </div>
  );
}
