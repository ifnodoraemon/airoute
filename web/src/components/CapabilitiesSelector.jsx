import { Layers, MessageSquare, Zap, Sparkles, Image, Volume2, Mic, Cpu, Sliders, Video, Check } from 'lucide-react';

const INGRESS_CAPABILITIES = [
  { id: 'openai_chat', name: 'Chat', nameZh: '对话', path: '/v1/chat/completions', icon: MessageSquare, color: 'text-brand-active' },
  { id: 'openai_response', name: 'Responses', nameZh: '智能体响应', path: '/v1/responses', icon: Zap, color: 'text-emerald-500' },
  { id: 'anthropic_messages', name: 'Claude Messages', nameZh: 'Claude 消息', path: '/v1/messages', icon: Sparkles, color: 'text-amber-500' },
  { id: 'images', name: 'Images', nameZh: '图像生成', path: '/v1/images/generations', icon: Image, color: 'text-emerald-500' },
  { id: 'audio_speech', name: 'TTS', nameZh: '语音合成', path: '/v1/audio/speech', icon: Volume2, color: 'text-brand-active' },
  { id: 'audio_transcription', name: 'STT', nameZh: '语音识别', path: '/v1/audio/transcriptions', icon: Mic, color: 'text-emerald-500' },
  { id: 'embeddings', name: 'Embeddings', nameZh: '向量嵌入', path: '/v1/embeddings', icon: Cpu, color: 'text-emerald-500' },
  { id: 'rerank', name: 'Rerank', nameZh: '文档重排', path: '/v1/rerank', icon: Sliders, color: 'text-amber-500' },
  { id: 'videos', name: 'Videos', nameZh: '视频生成', path: '/v1/videos/generations', icon: Video, color: 'text-brand-active' },
];

// Upstream wire markers are opt-in capability hints telling the gateway to
// forward native protocol payloads directly instead of translating them.
const WIRE_MARKERS = [
  {
    id: 'anthropic_native',
    name: 'Anthropic Native',
    nameZh: 'Anthropic 原生',
    path: 'upstream-native',
    hint: 'Upstream speaks Anthropic natively (no protocol translation)',
    hintZh: '上游原生支持 Anthropic 协议，网关不再做协议转换',
    icon: Sparkles,
    color: 'text-amber-500',
  },
];

const ALL_KNOWN_IDS = [...INGRESS_CAPABILITIES, ...WIRE_MARKERS].map(cap => cap.id);

function CapabilityTile({ cap, isChecked, isZh, onToggle }) {
  const Icon = cap.icon;
  return (
    <button
      type="button"
      aria-pressed={isChecked}
      onClick={() => onToggle(cap.id)}
      title={isZh ? (cap.hintZh || cap.path) : (cap.hint || cap.path)}
      className={`p-2.5 rounded-lg border text-left transition flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 ${
        isChecked
          ? 'bg-brand-selected border-brand/40 text-primary shadow-sm'
          : 'bg-surface border-light text-secondary hover:border-brand/40 opacity-75 hover:opacity-100'
      }`}
    >
      <div className="flex items-center justify-between w-full">
        <Icon className={`w-4 h-4 ${isChecked ? cap.color : 'text-secondary'}`} />
        <span className={`w-3.5 h-3.5 rounded-md border flex items-center justify-center ${
          isChecked
            ? 'bg-brand border-brand text-white'
            : 'border-light'
        }`}>
          {isChecked ? <Check className="w-2.5 h-2.5" aria-hidden="true" /> : null}
        </span>
      </div>
      <div className="mt-2">
        <div className="text-xs font-semibold leading-tight text-primary">{isZh ? (cap.nameZh || cap.name) : cap.name}</div>
        <div className="text-xs text-secondary font-mono truncate mt-0.5">{cap.path}</div>
      </div>
    </button>
  );
}

function CapabilitiesHeader({ isZh, selectedIngressCount, onSelectAll, onSelectChatOnly, onClear }) {
  return (
    <div className="flex items-center justify-between">
      <label className="text-xs font-semibold text-primary flex items-center space-x-1.5">
        <Layers className="w-3.5 h-3.5 text-brand-active" />
        <span>
          {isZh
            ? `协议能力 (${selectedIngressCount}/${INGRESS_CAPABILITIES.length})`
            : `Protocol Capabilities (${selectedIngressCount}/${INGRESS_CAPABILITIES.length})`}
        </span>
      </label>
      <div className="flex items-center space-x-2 text-xs">
        <button
          type="button"
          onClick={onSelectAll}
          className="text-brand-active hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
        >
          {isZh ? '全选' : 'Select All'}
        </button>
        <span className="text-light">·</span>
        <button
          type="button"
          onClick={onSelectChatOnly}
          className="text-brand-active hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
        >
          {isZh ? '仅对话' : 'Chat Only'}
        </button>
        <span className="text-light">·</span>
        <button
          type="button"
          onClick={onClear}
          className="text-rose-500 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35 rounded"
        >
          {isZh ? '清空' : 'Clear'}
        </button>
      </div>
    </div>
  );
}

function WireMarkersSection({ isZh, onToggle, protocols, selectedWireCount }) {
  return (
    <div className="border-t border-light pt-2.5 space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-secondary">
          {isZh ? '上游线协议标记' : 'Upstream Wire Markers'}
        </span>
        <span className="font-mono tabular-nums text-secondary">
          {selectedWireCount}/{WIRE_MARKERS.length}
        </span>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        {WIRE_MARKERS.map(cap => (
          <CapabilityTile
            key={cap.id}
            cap={cap}
            isChecked={protocols.includes(cap.id)}
            isZh={isZh}
            onToggle={onToggle}
          />
        ))}
      </div>
    </div>
  );
}

export default function CapabilitiesSelector({ protocols = [], onToggle, onSetProtocols, lang = 'zh' }) {
  const isZh = lang === 'zh';
  const unknownProtocols = protocols.filter(id => !ALL_KNOWN_IDS.includes(id));
  const selectedWireMarkers = protocols.filter(id => WIRE_MARKERS.some(m => m.id === id));
  const selectedIngressCount = INGRESS_CAPABILITIES.filter(cap => protocols.includes(cap.id)).length;

  const handleSelectAll = () => {
    onSetProtocols([...INGRESS_CAPABILITIES.map(c => c.id), ...selectedWireMarkers, ...unknownProtocols]);
  };
  const handleSelectChatOnly = () => {
    onSetProtocols(['openai_chat', 'openai_response', 'anthropic_messages', ...selectedWireMarkers, ...unknownProtocols]);
  };
  const handleClear = () => {
    onSetProtocols([...unknownProtocols]);
  };

  return (
    <div className="space-y-3">
      <CapabilitiesHeader
        isZh={isZh}
        selectedIngressCount={selectedIngressCount}
        onSelectAll={handleSelectAll}
        onSelectChatOnly={handleSelectChatOnly}
        onClear={handleClear}
      />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5">
        {INGRESS_CAPABILITIES.map(cap => (
          <CapabilityTile
            key={cap.id}
            cap={cap}
            isChecked={protocols.includes(cap.id)}
            isZh={isZh}
            onToggle={onToggle}
          />
        ))}
      </div>
      <WireMarkersSection
        isZh={isZh}
        onToggle={onToggle}
        protocols={protocols}
        selectedWireCount={selectedWireMarkers.length}
      />
    </div>
  );
}
