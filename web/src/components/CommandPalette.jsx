import { useEffect, useRef, useState } from 'react';
import useModalA11y from '../hooks/useModalA11y';
import {
  CommandPaletteFooter,
  CommandPaletteResults,
  CommandPaletteSearchBar,
  buildCommandPaletteItems,
  filterCommandPaletteItems,
} from './CommandPaletteItems';

function handlePaletteKeyDown(e, filteredItems, selectedIndex, setSelectedIndex) {
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    setSelectedIndex((prev) => (prev + 1) % (filteredItems.length || 1));
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    setSelectedIndex((prev) => (prev - 1 + (filteredItems.length || 1)) % (filteredItems.length || 1));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (filteredItems[selectedIndex]) filteredItems[selectedIndex].action();
  }
}

export default function CommandPalette({
  isOpen, onClose, setCurrentTab, setViewMode, models = [], adminUser, onOpenNewKey, onOpenNewChannel,
  toggleLang, lang, onLogout, showToast, onSelectModel, onOpenCopilotWithQuery,
}) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const isZh = lang === 'zh';

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen]);

  const allItems = buildCommandPaletteItems({
    isZh, isAdmin: adminUser?.role === 'admin', models, onClose, setCurrentTab, setViewMode, onOpenNewKey,
    onOpenNewChannel, toggleLang, onLogout, onSelectModel, showToast,
  });
  const filteredItems = filterCommandPaletteItems(allItems, query, isZh, onClose, onOpenCopilotWithQuery);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isOpen) return;
    listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView?.({ block: 'nearest' });
  }, [isOpen, selectedIndex]);

  useModalA11y(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isZh ? '全局搜索' : 'Global Search'}
        className="w-full max-w-xl bg-surface rounded-xl border border-light shadow-2xl overflow-hidden flex flex-col max-h-[75vh] animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => handlePaletteKeyDown(e, filteredItems, selectedIndex, setSelectedIndex)}
      >
        <CommandPaletteSearchBar {...{ inputRef, isZh, query, setQuery }} />
        <CommandPaletteResults {...{ filteredItems, isZh, listRef, onClose, onOpenCopilotWithQuery, query, selectedIndex, setSelectedIndex }} />
        <CommandPaletteFooter isZh={isZh} />
      </div>
    </div>
  );
}
