import {
  Info,
  Zap,
  AlertTriangle,
  ShieldAlert,
  Square,
  CheckSquare,
} from 'lucide-react';

const ALERT_STYLES = {
  note: {
    border: 'border-blue-200 dark:border-blue-800/60',
    bg: 'bg-blue-50/70 dark:bg-blue-950/30',
    text: 'text-blue-900 dark:text-blue-200',
    title: 'text-blue-700 dark:text-blue-300',
    Icon: Info,
    label: 'NOTE',
  },
  tip: {
    border: 'border-emerald-200 dark:border-emerald-800/60',
    bg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    text: 'text-emerald-900 dark:text-emerald-200',
    title: 'text-emerald-700 dark:text-emerald-300',
    Icon: Zap,
    label: 'TIP',
  },
  important: {
    border: 'border-brand/30',
    bg: 'bg-brand-selected/70',
    text: 'text-primary',
    title: 'text-brand-active',
    Icon: Info,
    label: 'IMPORTANT',
  },
  warning: {
    border: 'border-amber-200 dark:border-amber-800/60',
    bg: 'bg-amber-50/70 dark:bg-amber-950/30',
    text: 'text-amber-950 dark:text-amber-200',
    title: 'text-amber-700 dark:text-amber-300',
    Icon: AlertTriangle,
    label: 'WARNING',
  },
  danger: {
    border: 'border-rose-200 dark:border-rose-800/60',
    bg: 'bg-rose-50/70 dark:bg-rose-950/30',
    text: 'text-rose-950 dark:text-rose-200',
    title: 'text-rose-700 dark:text-rose-300',
    Icon: ShieldAlert,
    label: 'CAUTION',
  },
};

function detectAlertType(rawText) {
  const text = rawText.trim();
  const lower = text.toLowerCase();
  if (text.startsWith('[!NOTE]') || lower.startsWith('> [!note]')) return 'note';
  if (text.startsWith('[!TIP]') || lower.startsWith('> [!tip]')) return 'tip';
  if (text.startsWith('[!IMPORTANT]') || lower.startsWith('> [!important]')) return 'important';
  if (text.startsWith('[!WARNING]') || lower.startsWith('> [!warning]')) return 'warning';
  if (
    text.startsWith('[!CAUTION]') ||
    text.startsWith('[!DANGER]') ||
    lower.startsWith('> [!caution]')
  ) {
    return 'danger';
  }
  return null;
}

function stripAlertTag(tokens) {
  return tokens.map((tok, i) => {
    if (i === 0 && tok.type === 'paragraph' && tok.tokens) {
      const newSubTokens = tok.tokens.map((subTok, subI) => {
        if (subI === 0 && subTok.type === 'text') {
          const stripped = subTok.text.replace(
            /^>?\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION|DANGER)\]\s*\n?/i,
            ''
          );
          return { ...subTok, text: stripped, raw: stripped };
        }
        return subTok;
      });
      return { ...tok, tokens: newSubTokens };
    }
    return tok;
  });
}

function renderListItemTokens(item, depth, RenderInline, RenderBlockToken) {
  if (!item.tokens) return <span>{item.text}</span>;

  return item.tokens.map((subToken, subIdx) => {
    if (subToken.type === 'checkbox') return null;
    if (subToken.type === 'list') {
      return (
        <RenderList
          key={subIdx}
          token={subToken}
          depth={depth + 1}
          RenderInline={RenderInline}
          RenderBlockToken={RenderBlockToken}
        />
      );
    }
    if (subToken.type === 'text') {
      return (
        <RenderInline
          key={subIdx}
          tokens={subToken.tokens || [{ type: 'text', text: subToken.text }]}
        />
      );
    }
    if (subToken.type === 'paragraph') {
      return (
        <div key={subIdx} className="my-0.5">
          <RenderInline tokens={subToken.tokens} />
        </div>
      );
    }
    return <RenderBlockToken key={subIdx} token={subToken} />;
  });
}

export function RenderList({ token, depth = 0, RenderInline, RenderBlockToken }) {
  const isOrdered = token.ordered;
  const Tag = isOrdered ? 'ol' : 'ul';
  const listClass = `${
    isOrdered ? 'list-decimal' : 'list-disc'
  } pl-5 space-y-1.5 my-2 text-primary/90`;

  return (
    <Tag className={listClass} start={isOrdered ? token.start || 1 : undefined}>
      {token.items.map((item, itemIdx) => (
        <li
          key={itemIdx}
          className={`leading-relaxed ${
            item.task ? 'list-none -ml-4 flex items-start space-x-2 my-1' : ''
          }`}
        >
          {item.task && (
            <span className="mt-0.5 shrink-0 inline-flex items-center">
              {item.checked ? (
                <CheckSquare className="w-3.5 h-3.5 text-brand-active" />
              ) : (
                <Square className="w-3.5 h-3.5 text-secondary" />
              )}
            </span>
          )}
          <div className="flex-1 min-w-0">
            {renderListItemTokens(item, depth, RenderInline, RenderBlockToken)}
          </div>
        </li>
      ))}
    </Tag>
  );
}

export function BlockquoteBlock({ tokens = [], rawText = '', RenderBlockToken }) {
  const alertType = detectAlertType(rawText);

  if (alertType) {
    const cleanedTokens = stripAlertTag(tokens);
    const cfg = ALERT_STYLES[alertType] || ALERT_STYLES.note;
    const AlertIcon = cfg.Icon;

    return (
      <div className={`my-3 p-3 rounded-xl border ${cfg.border} ${cfg.bg} ${cfg.text} text-xs`}>
        <div className={`flex items-center gap-1.5 font-bold ${cfg.title} mb-1.5 text-xs`}>
          <AlertIcon className="w-3.5 h-3.5 shrink-0" />
          <span>{cfg.label}</span>
        </div>
        <div className="leading-relaxed space-y-1.5">
          {cleanedTokens.map((tok, idx) => (
            <RenderBlockToken key={idx} token={tok} />
          ))}
        </div>
      </div>
    );
  }

  return (
    <blockquote className="my-3 pl-3.5 py-1.5 border-l-4 border-brand bg-subtle/70 rounded-r-xl text-primary/90 text-xs italic leading-relaxed space-y-1">
      {tokens && tokens.length > 0 ? (
        tokens.map((tok, idx) => <RenderBlockToken key={idx} token={tok} />)
      ) : (
        <span>{rawText.trim()}</span>
      )}
    </blockquote>
  );
}

export function TableBlock({ header = [], rows = [], align = [], RenderInline }) {
  return (
    <div className="my-3 overflow-x-auto rounded-xl border border-light bg-surface shadow-2xs">
      <table className="w-full text-left border-collapse text-xs">
        <thead className="bg-subtle text-primary font-semibold border-b border-light">
          <tr>
            {header.map((col, idx) => (
              <th
                key={idx}
                className="py-2.5 px-3.5 text-xs font-semibold tracking-tight"
                style={{ textAlign: align[idx] || 'left' }}
              >
                <RenderInline tokens={col.tokens} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-light">
          {rows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-subtle/60 transition-colors">
              {row.map((cell, cIdx) => (
                <td
                  key={cIdx}
                  className="py-2.5 px-3.5 text-primary/90 text-xs leading-relaxed"
                  style={{ textAlign: align[cIdx] || 'left' }}
                >
                  <RenderInline tokens={cell.tokens} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
