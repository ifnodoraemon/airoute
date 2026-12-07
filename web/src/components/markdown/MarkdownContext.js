import { createContext, useContext } from 'react';
import { translations } from '../../i18n';

// Language of the markdown chrome (copy / wrap controls). The token renderers are
// plain module functions nested several levels deep, so the language is carried by
// a context scoped to one renderer instead of being threaded through every
// intermediate component. `MarkdownRenderer` takes an explicit `lang` prop from its
// callers; the context only avoids prop drilling below it.
export const MarkdownLangContext = createContext('zh');

export function useMarkdownStrings() {
  const lang = useContext(MarkdownLangContext);
  return translations[lang] || translations.zh;
}

export function safeMarkdownUrl(value, image = false) {
  const url = (value || '').trim();
  if (image && /^data:image\/(png|jpeg|gif|webp);base64,[a-z0-9+/=]+$/i.test(url)) return url;
  if (url.startsWith('#')) return image ? null : url;
  try {
    const parsed = new URL(url, window.location.origin);
    if (
      parsed.protocol === 'http:' ||
      parsed.protocol === 'https:' ||
      (!image && parsed.protocol === 'mailto:')
    ) {
      return url;
    }
  } catch {
    // Invalid URLs are rendered as text.
  }
  return null;
}
