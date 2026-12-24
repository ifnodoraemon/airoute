import { useMemo } from 'react';
import { marked } from 'marked';
import { ExternalLink } from 'lucide-react';
import { MarkdownLangContext, safeMarkdownUrl } from './markdown/MarkdownContext';
import { CodeBlock } from './markdown/MarkdownCodeBlock';
import { RenderList, BlockquoteBlock, TableBlock } from './markdown/MarkdownBlocks';

function renderLinkToken(token, idx) {
  const href = safeMarkdownUrl(token.href);
  if (!href) {
    return (
      <span key={idx}>
        <RenderInline tokens={token.tokens} />
      </span>
    );
  }
  const isHash = href.startsWith('#');
  return (
    <a
      key={idx}
      href={href}
      target={isHash ? '_self' : '_blank'}
      rel={isHash ? '' : 'noopener noreferrer'}
      className="inline-flex items-center gap-0.5 text-brand-active hover:text-brand-hover font-medium underline underline-offset-2 decoration-brand/50 hover:decoration-brand transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded-xs"
    >
      <RenderInline tokens={token.tokens} />
      {!isHash && <ExternalLink className="w-2.5 h-2.5 inline shrink-0 opacity-70" />}
    </a>
  );
}

function renderImageToken(token, idx) {
  const src = safeMarkdownUrl(token.href, true);
  if (!src) return <span key={idx}>{token.text || ''}</span>;
  return (
    <span key={idx} className="inline-block my-1.5 max-w-full">
      <img
        src={src}
        alt={token.text || 'image'}
        className="rounded-xl border border-light max-h-60 object-contain shadow-xs"
      />
      {token.text && (
        <span className="block text-xs text-center text-secondary mt-1 italic">
          {token.text}
        </span>
      )}
    </span>
  );
}

function renderHtmlToken(token, idx) {
  const raw = token.text || token.raw || '';
  const kbdMatch = raw.match(/^<kbd>([^<]+)<\/kbd>$/i);
  if (kbdMatch) {
    return (
      <kbd
        key={idx}
        className="px-1.5 py-0.5 mx-0.5 text-xs font-mono font-semibold bg-subtle text-primary border border-light rounded-md shadow-2xs"
      >
        {kbdMatch[1]}
      </kbd>
    );
  }
  return <span key={idx}>{raw}</span>;
}

// Inline Markdown Token Renderer
export function RenderInline({ tokens = [] }) {
  if (!tokens || tokens.length === 0) return null;

  return tokens.map((token, idx) => {
    switch (token.type) {
      case 'text':
      case 'escape':
        return <span key={idx}>{token.text}</span>;
      case 'strong':
        return (
          <strong key={idx} className="font-bold text-primary">
            <RenderInline tokens={token.tokens} />
          </strong>
        );
      case 'em':
        return (
          <em key={idx} className="italic text-primary/90">
            <RenderInline tokens={token.tokens} />
          </em>
        );
      case 'codespan':
        return (
          <code
            key={idx}
            className="px-1.5 py-0.5 mx-0.5 rounded-md font-mono text-[11px] font-semibold bg-brand-selected text-brand-active border border-brand/20"
          >
            {token.text}
          </code>
        );
      case 'link':
        return renderLinkToken(token, idx);
      case 'del':
        return (
          <del key={idx} className="line-through text-secondary">
            <RenderInline tokens={token.tokens} />
          </del>
        );
      case 'image':
        return renderImageToken(token, idx);
      case 'html':
        return renderHtmlToken(token, idx);
      case 'br':
        return <br key={idx} />;
      default:
        return <span key={idx}>{token.text || token.raw}</span>;
    }
  });
}

function renderHeadingToken(token) {
  if (token.depth === 1) {
    return (
      <h1 className="text-base font-bold text-primary mt-4 mb-2 pb-1.5 border-b border-light">
        <RenderInline tokens={token.tokens} />
      </h1>
    );
  }
  if (token.depth === 2) {
    return (
      <h2 className="text-sm font-bold text-primary mt-3.5 mb-1.5">
        <RenderInline tokens={token.tokens} />
      </h2>
    );
  }
  if (token.depth === 3) {
    return (
      <h3 className="text-xs font-bold text-brand-active mt-3 mb-1">
        <RenderInline tokens={token.tokens} />
      </h3>
    );
  }
  return (
    <h4 className="text-xs font-semibold text-primary mt-2 mb-0.5">
      <RenderInline tokens={token.tokens} />
    </h4>
  );
}

function RenderBlockToken({ token }) {
  if (!token) return null;

  switch (token.type) {
    case 'heading':
      return renderHeadingToken(token);
    case 'paragraph':
      return (
        <p className="my-1.5 leading-relaxed">
          <RenderInline tokens={token.tokens} />
        </p>
      );
    case 'code':
      return <CodeBlock code={token.text} lang={token.lang} />;
    case 'blockquote':
      return (
        <BlockquoteBlock
          tokens={token.tokens}
          rawText={token.text || token.raw}
          RenderBlockToken={RenderBlockToken}
        />
      );
    case 'list':
      return (
        <RenderList
          token={token}
          RenderInline={RenderInline}
          RenderBlockToken={RenderBlockToken}
        />
      );
    case 'table':
      return (
        <TableBlock
          header={token.header}
          rows={token.rows}
          align={token.align}
          RenderInline={RenderInline}
        />
      );
    case 'hr':
      return <hr className="my-3 border-light" />;
    case 'space':
      return null;
    default:
      return <div className="whitespace-pre-wrap leading-relaxed">{token.raw}</div>;
  }
}

// `lang` is the console language ('zh' | 'en'); it localises the code-block chrome
// (copy / wrap controls, line counter) and is provided to the token renderers.
export default function MarkdownRenderer({ content = '', lang = 'zh' }) {
  // Auto-close unclosed markdown code fences if streaming cut off in the middle
  const normalizedContent = useMemo(() => {
    let text = content;
    const tripleBackticks = (text.match(/```/g) || []).length;
    if (tripleBackticks % 2 !== 0) {
      // Close the fence that the stream has not finished yet. The newline is added
      // only when the text does not already end with one: appending "\n```"
      // unconditionally put an extra blank line inside the code block, which the
      // block's own line counter then reported ("4 lines" for three lines of code).
      if (!text.endsWith('\n')) text += '\n';
      text += '```';
    }
    return text;
  }, [content]);

  const tokens = useMemo(() => {
    if (!normalizedContent) return [];
    try {
      return marked.lexer(normalizedContent);
    } catch {
      return null;
    }
  }, [normalizedContent]);

  if (!content) return null;
  if (tokens === null) {
    return <div className="whitespace-pre-wrap leading-relaxed">{content}</div>;
  }

  return (
    <MarkdownLangContext.Provider value={lang}>
      <div className="space-y-2 text-xs leading-relaxed text-primary select-text">
        {tokens.map((token, idx) => (
          <RenderBlockToken key={idx} token={token} />
        ))}
      </div>
    </MarkdownLangContext.Provider>
  );
}
