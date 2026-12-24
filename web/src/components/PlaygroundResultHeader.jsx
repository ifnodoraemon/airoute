import { Code, Terminal, Square } from 'lucide-react';

function PlaygroundResultActions({
  curlUnsupportedReason, handleCopyCurl, handleStopGeneration, isZh, playLoading,
  playStopped, onClear,
}) {
  return (
    <div className="flex items-center space-x-2">
      {playLoading && (
        <button
          type="button"
          onClick={handleStopGeneration}
          className="ui-btn-danger ui-btn-sm"
          title={isZh ? '中断当前生成，保留已接收的内容' : 'Abort the current generation and keep what was received'}
        >
          <Square className="w-3 h-3 fill-current" />
          <span>{isZh ? '停止生成' : 'Stop'}</span>
        </button>
      )}
      {playStopped && !playLoading && (
        <span className="ui-chip" title={isZh ? '生成已被手动停止，已保留部分输出' : 'Generation was stopped manually; partial output is kept'}>
          <span className="inline-block w-1.5 h-1.5 rounded-full bg-secondary" />
          <span>{isZh ? '已停止生成' : 'Generation stopped'}</span>
        </span>
      )}
      <span
        className="inline-flex"
        title={curlUnsupportedReason || (isZh ? '复制与当前请求完全一致的 cURL 命令' : 'Copy a cURL command that matches the current request exactly')}
      >
        <button
          type="button"
          onClick={handleCopyCurl}
          disabled={!!curlUnsupportedReason}
          className="ui-btn-secondary ui-btn-sm"
        >
          <Code className="w-3 h-3 text-brand-active" />
          <span>{isZh ? '复制 cURL' : 'Copy cURL'}</span>
        </button>
      </span>
      <button
        onClick={onClear}
        className="px-2 py-1 text-xs text-secondary hover:text-rose-600 dark:hover:text-rose-400 transition cursor-pointer"
      >
        {isZh ? '清空会话' : 'Clear Chat'}
      </button>
    </div>
  );
}

export default function PlaygroundResultHeader({
  curlUnsupportedReason, handleCopyCurl, handleStopGeneration, isZh, playLoading, playModality, playMode,
  playStopped, setArenaOutputB, setImgResult, setMessages, setPlayOutput, setPlayReasoningOutput,
  setPlayStopped, setTtsAudioUrl
}) {
  const onClear = () => {
    setMessages([]);
    setPlayOutput('');
    setPlayReasoningOutput('');
    setArenaOutputB('');
    setImgResult(null);
    setTtsAudioUrl(null);
    setPlayStopped(false);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light mb-3 text-xs">
      <div className="flex items-center space-x-2">
        <Terminal className="w-4 h-4 text-brand-active" />
        <span className="font-bold text-primary">
          {playModality === 'chat'
            ? (playMode === 'arena' ? (isZh ? '双模型对比' : 'Model Arena Side-by-Side Comparison') : (isZh ? '对话' : 'Chat'))
            : (isZh ? '多模态结果呈现' : 'Multimodal Output Stream')}
        </span>
      </div>
      <PlaygroundResultActions
        curlUnsupportedReason={curlUnsupportedReason}
        handleCopyCurl={handleCopyCurl}
        handleStopGeneration={handleStopGeneration}
        isZh={isZh}
        playLoading={playLoading}
        playStopped={playStopped}
        onClear={onClear}
      />
    </div>
  );
}
