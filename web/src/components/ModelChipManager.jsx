import { useState, useEffect } from 'react';
import { requestConfirm } from '../lib/confirmBus';
import { Tag, Plus, X, Trash2, List, Grid, Search } from 'lucide-react';

function normalizeModelList(models) {
  if (Array.isArray(models)) return models;
  if (typeof models === 'string') return models.split(',').map((s) => s.trim()).filter(Boolean);
  return [];
}

function ModelChipHeader({ count, isTextMode, isZh, onClearAll, onToggleTextMode }) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center space-x-2">
        <label className="text-xs font-semibold text-primary flex items-center space-x-1.5">
          <Tag className="w-3.5 h-3.5 text-brand-active" />
          <span>{isZh ? '支持模型列表' : 'Supported Models'}</span>
        </label>
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
          count > 0
            ? 'bg-brand-selected text-brand-active border border-brand/25'
            : 'bg-subtle text-secondary'
        }`}>
          {count > 0 ? (isZh ? `已配置 ${count} 个模型` : `${count} models configured`) : (isZh ? '暂无模型' : 'No models')}
        </span>
      </div>
      <div className="flex items-center space-x-2">
        {count > 0 && (
          <button type="button" onClick={onClearAll} className="text-xs text-rose-500 hover:text-rose-700 transition flex items-center space-x-1">
            <Trash2 className="w-3 h-3" />
            <span>{isZh ? '清空' : 'Clear'}</span>
          </button>
        )}
        <button type="button" onClick={onToggleTextMode} className="text-xs text-brand-active hover:underline flex items-center space-x-1 cursor-pointer">
          {isTextMode ? <Grid className="w-3 h-3" /> : <List className="w-3 h-3" />}
          <span>{isTextMode ? (isZh ? '切换标签视图' : 'Chip View') : (isZh ? '批量文本编辑' : 'Bulk Edit')}</span>
        </button>
      </div>
    </div>
  );
}

function ModelChipTagGrid({ modelList, filteredList, filterQuery, setFilterQuery, onRemove, isZh }) {
  return (
    <>
      <div className="min-h-[76px] max-h-40 overflow-y-auto p-2.5 rounded-xl bg-subtle border border-light flex flex-wrap gap-1.5 items-start content-start">
        {modelList.length === 0 ? (
          <div className="ui-meta w-full py-4 text-center flex flex-col items-center justify-center space-y-1">
            <span>{isZh ? '暂无模型' : 'No models'}</span>
          </div>
        ) : (
          filteredList.map((m) => (
            <span key={m} className="group inline-flex items-center space-x-1 px-2.5 py-1 rounded-lg bg-surface border border-light text-xs font-mono text-primary shadow-sm hover:border-brand transition">
              <span>{m}</span>
              <button
                type="button" onClick={() => onRemove(m)}
                className="text-secondary hover:text-rose-500 dark:hover:text-rose-400 transition p-0.5 rounded-sm"
                title={isZh ? `移除 ${m}` : `Remove ${m}`}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))
        )}
      </div>
      {modelList.length > 6 && (
        <div className="relative">
          <Search className="w-3 h-3 text-secondary absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text" value={filterQuery} onChange={(e) => setFilterQuery(e.target.value)}
            placeholder={isZh ? '在已添加的模型中过滤...' : 'Filter configured models...'}
            className="ui-field ui-field-sm pl-8"
          />
        </div>
      )}
    </>
  );
}

function ModelChipAddBar({ inputVal, setInputVal, onAdd, isZh }) {
  return (
    <div className="flex space-x-2 pt-0.5">
      <input
        type="text" value={inputVal} onChange={(e) => setInputVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            onAdd();
          }
        }}
        placeholder={isZh ? '模型名称 (回车添加)' : 'Model name (Press Enter)'}
        className="ui-field font-mono flex-1"
      />
      <button
        type="button" onClick={() => onAdd()}
        className="px-3.5 py-2 bg-subtle hover:bg-brand-selected text-primary hover:text-brand-active border border-light rounded-xl text-xs font-medium flex items-center space-x-1 transition shrink-0"
      >
        <Plus className="w-3.5 h-3.5" />
        <span>{isZh ? '添加' : 'Add'}</span>
      </button>
    </div>
  );
}

function parseModelItems(raw) {
  return raw.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
}

export default function ModelChipManager({ models = [], onChange, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const [inputVal, setInputVal] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
  const [isTextMode, setIsTextMode] = useState(false);
  const modelList = normalizeModelList(models);
  const [rawText, setRawText] = useState(() => modelList.join('\n'));

  useEffect(() => {
    if (!isTextMode) setRawText(normalizeModelList(models).join('\n'));
  }, [models, isTextMode]);

  const toggleTextMode = () => {
    if (!isTextMode) setRawText(modelList.join('\n'));
    setIsTextMode(!isTextMode);
  };
  const handleAdd = (valToAdd) => {
    const raw = (valToAdd !== undefined ? valToAdd : inputVal).trim();
    if (!raw) return;
    onChange(Array.from(new Set([...modelList, ...parseModelItems(raw)])));
    setInputVal('');
  };
  const handleRemove = (modelToRemove) => onChange(modelList.filter((m) => m !== modelToRemove));
  const handleClearAll = async () => {
    if (modelList.length === 0) return;
    const title = isZh ? '清空模型' : 'Clear models';
    const description = isZh ? `确定清空已添加的 ${modelList.length} 个模型？` : `Clear all ${modelList.length} configured models?`;
    if (await requestConfirm({ title, description })) onChange([]);
  };
  const handleTextareaChange = (e) => {
    setRawText(e.target.value);
    onChange(Array.from(new Set(parseModelItems(e.target.value))));
  };
  const filteredList = modelList.filter((m) => m.toLowerCase().includes(filterQuery.toLowerCase()));

  return (
    <div className="space-y-2.5">
      <ModelChipHeader count={modelList.length} isTextMode={isTextMode} isZh={isZh} onClearAll={handleClearAll} onToggleTextMode={toggleTextMode} />
      {isTextMode ? (
        <div>
          <textarea
            rows={4} value={rawText} onChange={handleTextareaChange}
            placeholder={isZh ? '每行一个模型名称，或用逗号隔开...' : 'One model per line, or comma-separated...'}
            className="ui-field font-mono leading-relaxed"
          />
        </div>
      ) : (
        <div className="space-y-2">
          <ModelChipTagGrid modelList={modelList} filteredList={filteredList} filterQuery={filterQuery} setFilterQuery={setFilterQuery} onRemove={handleRemove} isZh={isZh} />
          <ModelChipAddBar inputVal={inputVal} setInputVal={setInputVal} onAdd={handleAdd} isZh={isZh} />
        </div>
      )}
    </div>
  );
}
