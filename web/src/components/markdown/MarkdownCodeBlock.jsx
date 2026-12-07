import { Fragment, useMemo, useState } from 'react';
import { Copy, Check, FileCode, Terminal, Code } from 'lucide-react';
import { copyToClipboard as crossOriginCopy } from '../../config';
import { useMarkdownStrings } from './MarkdownContext';

const JSON_TOKEN_REGEX =
  /("(\\u[a-zA-Z0-9]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g;
const SHELL_TOKEN_REGEX = /(\$[A-Z0-9_]+|\${[A-Z0-9_]+}|--?[a-zA-Z0-9_-]+)/g;
const PYTHON_KEYWORDS_REGEX =
  /\b(def|class|import|from|as|return|if|elif|else|for|while|try|except|finally|with|in|is|not|and|or|lambda|yield|True|False|None|async|await)\b/g;

export function highlightMatches(code, regex, classify) {
  const nodes = [];
  let offset = 0;
  for (const match of code.matchAll(regex)) {
    if (match.index > offset) nodes.push(code.slice(offset, match.index));
    nodes.push(
      <span key={match.index} className={classify(match[0])}>
        {match[0]}
      </span>
    );
    offset = match.index + match[0].length;
  }
  if (offset < code.length) nodes.push(code.slice(offset));
  return nodes;
}

function classifyJsonToken(match) {
  if (/^"/.test(match)) {
    return /:$/.test(match) ? 'text-sky-400 font-semibold' : 'text-emerald-400';
  }
  if (/true|false/.test(match)) return 'text-purple-400 font-bold';
  if (/null/.test(match)) return 'text-rose-400 font-bold';
  return 'text-amber-400';
}

function highlightLineBasedCode(code, regex, classify) {
  const lines = code.split('\n');
  return (
    <span>
      {lines.map((line, index) => {
        const suffix = index < lines.length - 1 && '\n';
        if (line.trim().startsWith('#')) {
          return (
            <Fragment key={index}>
              <span className="text-slate-500 italic">{line}</span>
              {suffix}
            </Fragment>
          );
        }
        return (
          <Fragment key={index}>
            {highlightMatches(line, regex, classify)}
            {suffix}
          </Fragment>
        );
      })}
    </span>
  );
}

// Syntax colorizer helper for code blocks. React escapes every code fragment.
export function renderHighlightedCode(code = '', lang = '') {
  const normalizedLang = (lang || '').toLowerCase().trim();

  if (normalizedLang === 'json') {
    return <span>{highlightMatches(code, JSON_TOKEN_REGEX, classifyJsonToken)}</span>;
  }

  if (['bash', 'sh', 'shell', 'zsh', 'curl'].includes(normalizedLang)) {
    return highlightLineBasedCode(code, SHELL_TOKEN_REGEX, (match) =>
      match.startsWith('-') ? 'text-sky-300 font-medium' : 'text-amber-400 font-semibold'
    );
  }

  if (['python', 'py'].includes(normalizedLang)) {
    return highlightLineBasedCode(
      code,
      PYTHON_KEYWORDS_REGEX,
      () => 'text-purple-400 font-bold'
    );
  }

  return <span>{code}</span>;
}

function renderLangIcon(cleanLang) {
  if (cleanLang === 'json') return <FileCode className="w-3.5 h-3.5 text-amber-400" />;
  if (['bash', 'sh', 'curl'].includes(cleanLang)) {
    return <Terminal className="w-3.5 h-3.5 text-emerald-400" />;
  }
  return <Code className="w-3.5 h-3.5 text-sky-400" />;
}

export function CodeBlock({ code = '', lang = '' }) {
  const [copied, setCopied] = useState(false);
  const [isWrapped, setIsWrapped] = useState(false);
  const t = useMarkdownStrings();

  const cleanLang = (lang || 'code').toLowerCase().trim();

  const handleCopy = async () => {
    await crossOriginCopy(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const lineCount = useMemo(() => (code || '').split('\n').length, [code]);

  return (
    <div className="my-3 rounded-xl border border-slate-800 bg-code-bg text-code-text overflow-hidden shadow-sm">
      <div className="flex items-center justify-between px-3.5 py-2 bg-white/[0.04] border-b border-white/10 text-xs text-slate-400 font-mono">
        <div className="flex items-center space-x-2">
          {renderLangIcon(cleanLang)}
          <span className="font-semibold uppercase tracking-wider text-xs text-slate-300">
            {cleanLang}
          </span>
          {lineCount > 1 && (
            <span className="text-xs text-slate-400 tabular-nums">
              ({lineCount} {t.mdLines})
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2">
          <button
            type="button"
            onClick={() => setIsWrapped(!isWrapped)}
            className="text-xs text-slate-400 hover:text-slate-200 transition cursor-pointer px-1.5 py-0.5 rounded hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            title={t.mdWrapToggle}
          >
            {isWrapped ? t.mdWrapOff : t.mdWrapOn}
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1 text-slate-200 hover:text-white transition cursor-pointer px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            title={t.mdCopyTitle}
          >
            {copied ? (
              <Check className="w-3 h-3 text-emerald-400" />
            ) : (
              <Copy className="w-3 h-3 text-slate-400" />
            )}
            <span>{copied ? t.mdCopied : t.mdCopy}</span>
          </button>
        </div>
      </div>

      <pre
        className={`p-3.5 text-[11px] font-mono leading-relaxed select-text max-h-[380px] overflow-y-auto ${
          isWrapped ? 'whitespace-pre-wrap break-all' : 'overflow-x-auto whitespace-pre'
        }`}
      >
        <code>{renderHighlightedCode(code, cleanLang)}</code>
      </pre>
    </div>
  );
}
