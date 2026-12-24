import { Languages, ShieldCheck, MessageSquare, Image as ImageIcon, Volume2, Mic, Video, Cpu, Sliders, Sparkles, Split } from 'lucide-react';

const protocolTabs = (isZh) => [
  { id: 'responses', label: 'Responses', icon: MessageSquare, activeColor: 'bg-brand text-white' },
  { id: 'messages', label: 'Messages', icon: MessageSquare, activeColor: 'bg-brand text-white' },
  { id: 'moderation', label: isZh ? '内容审核' : 'Moderation', icon: ShieldCheck, activeColor: 'bg-brand text-white' },
  { id: 'audio_translation', label: isZh ? '音频翻译' : 'Audio translation', icon: Languages, activeColor: 'bg-brand text-white' },
];

const buildModalityTabs = (isZh) => [
  { id: 'gemini', label: isZh ? 'Gemini 原生' : 'Gemini Native', icon: Sparkles, activeColor: 'bg-brand text-white' },
  { id: 'chat', label: isZh ? 'Chat 对话' : 'Chat', icon: MessageSquare, activeColor: 'bg-brand text-white' },
  ...protocolTabs(isZh),
  { id: 'images', label: isZh ? 'Images 绘图' : 'Images', icon: ImageIcon, activeColor: 'bg-brand text-white' },
  { id: 'audio_speech', label: isZh ? 'TTS 语音合成' : 'TTS Speech', icon: Volume2, activeColor: 'bg-brand text-white' },
  { id: 'audio_transcription', label: isZh ? 'STT 语音转写' : 'STT Audio', icon: Mic, activeColor: 'bg-brand text-white' },
  { id: 'videos', label: isZh ? 'Video 视频生成' : 'Videos', icon: Video, activeColor: 'bg-brand text-white' },
  { id: 'embeddings', label: isZh ? 'Embedding 向量' : 'Embeddings', icon: Cpu, activeColor: 'bg-brand text-white' },
  { id: 'rerank', label: isZh ? 'Rerank 重排' : 'Rerank', icon: Sliders, activeColor: 'bg-brand text-white' },
];

function ArenaModeSwitch({ isZh, playMode, setPlayMode }) {
  return (
    <div className="flex items-center space-x-1 bg-subtle p-1 rounded-lg">
      <button
        onClick={() => setPlayMode('single')}
        className={`px-2.5 py-1 rounded-md text-xs font-medium transition cursor-pointer ${
          playMode === 'single'
            ? 'bg-surface text-brand-active shadow-sm font-semibold'
            : 'text-secondary hover:text-primary'
        }`}
      >
        {isZh ? '单模型' : 'Single Model'}
      </button>
      <button
        onClick={() => setPlayMode('arena')}
        className={`px-2.5 py-1 rounded-md text-xs font-medium flex items-center space-x-1 transition cursor-pointer ${
          playMode === 'arena'
            ? 'bg-brand text-white shadow-sm font-semibold'
            : 'text-secondary hover:text-primary'
        }`}
      >
        <Split className="w-3 h-3" />
        <span>{isZh ? '双模型对决 (Arena)' : 'Model Arena'}</span>
      </button>
    </div>
  );
}

export default function PlaygroundModalityBar({ isZh, playModality, playMode, setPlayModality, setPlayMode, setPlayStopped }) {
  return (
    <div className="bg-surface border border-light rounded-2xl p-1.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {buildModalityTabs(isZh).map(tab => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              onClick={() => {
                setPlayModality(tab.id);
                setPlayStopped(false);
              }}
              className={`flex items-center space-x-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition cursor-pointer ${
                playModality === tab.id
                  ? `${tab.activeColor} shadow-sm font-semibold`
                  : 'text-secondary hover:bg-subtle hover:text-primary'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {playModality === 'chat' && (
        <ArenaModeSwitch isZh={isZh} playMode={playMode} setPlayMode={setPlayMode} />
      )}
    </div>
  );
}
