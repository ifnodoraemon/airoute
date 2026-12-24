
function TemperatureControl({ isZh, temperature, setTemperature }) {
  return (
    <div>
      <div className="flex justify-between text-xs font-semibold text-secondary mb-1">
        <span>{isZh ? '温度' : 'Temperature'}</span>
        <span className="font-mono text-brand-active">{temperature}</span>
      </div>
      <input
        type="range"
        min="0"
        max="2"
        step="0.1"
        value={temperature}
        onChange={(e) => setTemperature(parseFloat(e.target.value))}
        className="w-full accent-brand cursor-pointer"
      />
    </div>
  );
}

function MaxTokensPresets({ isZh, maxTokens, setMaxTokens }) {
  const presets = [
    { label: isZh ? '自动' : 'Auto', val: '' },
    { label: '2K', val: 2048 },
    { label: '4K', val: 4096 },
    { label: '8K', val: 8192 },
    { label: '16K', val: 16384 },
    { label: '32K', val: 32768 },
    { label: '64K', val: 65536 },
    { label: '128K', val: 131072 },
  ];
  return (
    <div className="flex flex-wrap gap-1 mb-2">
      {presets.map((p, i) => {
        const isActive = (p.val === '' && (maxTokens === '' || maxTokens === 0)) || (p.val !== '' && Number(maxTokens) === p.val);
        return (
          <button
            key={i}
            type="button"
            onClick={() => setMaxTokens(p.val)}
            className={`px-2 py-0.5 text-[10px] font-mono rounded-md border transition cursor-pointer ${
              isActive
                ? 'bg-brand text-white border-[#355CFF] font-bold shadow-xs'
                : 'bg-subtle text-secondary border-light hover:bg-[#E4E6E9] dark:hover:bg-[#2C3038]'
            }`}
          >
            {p.label}
          </button>
        );
      })}
    </div>
  );
}

function MaxTokensControl({ isZh, maxTokens, setMaxTokens }) {
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold text-secondary mb-1.5">
        <span>{isZh ? '输出上限' : 'Max Tokens'}</span>
        <div className="flex items-center space-x-1.5">
          <input
            type="number"
            min="1"
            max="1048576"
            step="256"
            placeholder={isZh ? '自动' : 'Auto'}
            value={maxTokens}
            onChange={(e) => {
              const val = e.target.value;
              setMaxTokens(val === '' ? '' : Math.max(1, parseInt(val) || ''));
            }}
            className="ui-field ui-field-sm w-20 text-right font-mono font-bold text-brand-active"
            title={isZh ? '输入任意正整数，留空表示不限制（自动按模型上限）' : 'Enter arbitrary number or leave empty for auto'}
          />
          <span className="ui-meta font-mono">{maxTokens ? '' : (isZh ? '(自动)' : '(Auto)')}</span>
        </div>
      </div>
      <MaxTokensPresets isZh={isZh} maxTokens={maxTokens} setMaxTokens={setMaxTokens} />
      <input
        type="range"
        min="256"
        max="131072"
        step="256"
        value={maxTokens ? Math.min(131072, Math.max(256, Number(maxTokens))) : 2048}
        onChange={(e) => setMaxTokens(parseInt(e.target.value))}
        className="w-full accent-brand cursor-pointer"
      />
      <div className="flex justify-between ui-meta font-mono mt-0.5">
        <span>256</span>
        <span>16K</span>
        <span>64K</span>
        <span>128K</span>
      </div>
    </div>
  );
}

export default function PlaygroundHyperparameters({
  isZh, maxTokens, playStream, setMaxTokens, setPlayStream, setTemperature, temperature
}) {
  return (
    <div className="space-y-3 pt-2 border-t border-light">
      <TemperatureControl isZh={isZh} temperature={temperature} setTemperature={setTemperature} />
      <MaxTokensControl isZh={isZh} maxTokens={maxTokens} setMaxTokens={setMaxTokens} />
      <div className="flex items-center space-x-2 pt-1">
        <input
          type="checkbox"
          id="streamCheck"
          checked={playStream}
          onChange={(e) => setPlayStream(e.target.checked)}
          className="rounded-sm border-light text-[#355CFF] focus:ring-0 cursor-pointer"
        />
        <label htmlFor="streamCheck" className="text-xs font-semibold text-primary cursor-pointer">
          {isZh ? '流式输出' : 'Enable SSE Streaming'}
        </label>
      </div>
    </div>
  );
}
