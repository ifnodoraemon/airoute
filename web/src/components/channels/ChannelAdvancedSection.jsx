import { ChevronDown } from 'lucide-react';
import ModelThinkingCapabilities from '../ModelThinkingCapabilities';
import ModelMappingEditor from '../ModelMappingEditor';
import CapabilitiesSelector from '../CapabilitiesSelector';
import ChannelCapacityFields from '../ChannelCapacityFields';

// Reads a numeric input without rewriting the value the operator typed.
//
// The routing fields used to be `parseInt(...) || 1` / `|| 10`, which turned an
// explicit 0 into 1/10 in the form before the request was even built: the console
// silently disagreed with what the operator saw. An empty field maps to 0, which
// the gateway documents as "use the default".
function parseIntOrZero(raw) {
  const parsed = parseInt(raw, 10);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function ChannelEngineSelect({ value, onChange, isZh }) {
  return (
    <div>
      <label className="block font-medium text-primary mb-1">
        {isZh ? '服务引擎类型' : 'Engine Type'}
      </label>
      <select value={value} onChange={onChange} className="ui-field cursor-pointer">
        <option value="gpustack">GPUStack</option>
        <option value="deepseek">DeepSeek</option>
        <option value="openai">{isZh ? 'OpenAI (及所有兼容服务商)' : 'OpenAI (and compatible)'}</option>
        <option value="anthropic">Claude / Anthropic</option>
        <option value="gemini">Gemini</option>
        <option value="vertex">Google Vertex AI</option>
        <option value="vllm">vLLM</option>
        <option value="sglang">SGLang</option>
        <option value="ollama">Ollama</option>
        <option value="sub2api">Sub2API</option>
        <option value="custom">{isZh ? '自定义兼容引擎 (Custom Engine)' : 'Custom / Compatible Engine'}</option>
      </select>
    </div>
  );
}

function ChannelRoutingNumbers({ newChannel, setNewChannel, isZh }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      <div>
        <label className="ui-label-sm">{isZh ? '优先级 (1最先)' : 'Priority (1 highest)'}</label>
        <input
          type="number"
          value={newChannel.priority}
          onChange={(e) => setNewChannel({ ...newChannel, priority: parseIntOrZero(e.target.value) })}
          className="ui-field ui-field-sm font-mono tabular-nums"
        />
      </div>
      <div>
        <label className="ui-label-sm">{isZh ? '负载权重' : 'Weight'}</label>
        <input
          type="number"
          value={newChannel.weight}
          onChange={(e) => setNewChannel({ ...newChannel, weight: parseIntOrZero(e.target.value) })}
          className="ui-field ui-field-sm font-mono tabular-nums"
        />
      </div>
      <div>
        <label className="ui-label-sm">{isZh ? '超时时间 (秒)' : 'Timeout (s)'}</label>
        <input
          type="number"
          value={newChannel.timeout_seconds || 60}
          onChange={(e) => setNewChannel({ ...newChannel, timeout_seconds: parseInt(e.target.value, 10) || 60 })}
          className="ui-field ui-field-sm font-mono tabular-nums"
        />
      </div>
    </div>
  );
}

export default function ChannelAdvancedSection({
  editingChannelId,
  newChannel,
  resolvedCapabilities = {},
  upstreamModels = [],
  setNewChannel,
  toggleProtocol,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';

  return (
    <>
      <ModelThinkingCapabilities
        resolvedCapabilities={resolvedCapabilities}
        upstreamModels={upstreamModels}
        channel={newChannel}
        channelId={editingChannelId}
        onChange={setNewChannel}
        isZh={isZh}
      />
      <details className="group border border-light rounded-xl p-3.5 bg-subtle/40">
        <summary className="font-medium text-primary cursor-pointer flex items-center justify-between select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded">
          <span>{isZh ? '高级设置' : 'Advanced Settings'}</span>
          <ChevronDown className="w-3.5 h-3.5 text-secondary group-open:rotate-180 transition-transform" />
        </summary>

        <div className="pt-3 space-y-3.5 border-t border-light mt-2.5">
          <ChannelEngineSelect
            value={newChannel.type}
            onChange={(e) => setNewChannel({ ...newChannel, type: e.target.value })}
            isZh={isZh}
          />
          <ModelMappingEditor
            rows={newChannel.mapping_rules}
            onChange={(val) => setNewChannel((prev) => ({ ...prev, mapping_rules: val }))}
            lang={lang}
          />
          <CapabilitiesSelector
            protocols={newChannel.protocols}
            onToggle={toggleProtocol}
            onSetProtocols={(list) => setNewChannel((prev) => ({ ...prev, protocols: list }))}
            lang={lang}
          />
          <ChannelRoutingNumbers newChannel={newChannel} setNewChannel={setNewChannel} isZh={isZh} />
          <ChannelCapacityFields channel={newChannel} onChange={setNewChannel} isZh={isZh} />
        </div>
      </details>
    </>
  );
}
