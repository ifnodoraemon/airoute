import {
  PlaygroundArenaChat,
  PlaygroundChatFooter,
  PlaygroundSingleChat,
} from './PlaygroundChatSections';

export default function PlaygroundChatBody({
  activeChatModel, arenaDurationB, arenaModelB, arenaOutputB, arenaReasoningB, arenaTTFTB, arenaThinkingB,
  arenaTokensPerSecB, chatInput, chatInputRef, handleOptimizeChatInput, handleRunChat, isZh, lang, messages,
  offPeak, playLoading, playMode, playModel, playOutput, playReasoningOutput, playTTFTMs, playThinking,
  playTokensPerSec, setChatInput, showSystemPrompt, systemPrompt
}) {
  return (
    <div className="flex-1 flex flex-col min-h-0">
      {playMode === 'single' ? (
        <PlaygroundSingleChat
          isZh={isZh}
          lang={lang}
          messages={messages}
          playLoading={playLoading}
          playModel={playModel}
          playOutput={playOutput}
          playReasoningOutput={playReasoningOutput}
          playThinking={playThinking}
        />
      ) : (
        <PlaygroundArenaChat
          arenaDurationB={arenaDurationB}
          arenaModelB={arenaModelB}
          arenaOutputB={arenaOutputB}
          arenaReasoningB={arenaReasoningB}
          arenaTTFTB={arenaTTFTB}
          arenaThinkingB={arenaThinkingB}
          arenaTokensPerSecB={arenaTokensPerSecB}
          isZh={isZh}
          lang={lang}
          playLoading={playLoading}
          playModel={playModel}
          playOutput={playOutput}
          playReasoningOutput={playReasoningOutput}
          playTTFTMs={playTTFTMs}
          playTokensPerSec={playTokensPerSec}
        />
      )}

      <PlaygroundChatFooter
        activeChatModel={activeChatModel}
        chatInput={chatInput}
        chatInputRef={chatInputRef}
        handleOptimizeChatInput={handleOptimizeChatInput}
        handleRunChat={handleRunChat}
        isZh={isZh}
        offPeak={offPeak}
        playLoading={playLoading}
        playMode={playMode}
        setChatInput={setChatInput}
        showSystemPrompt={showSystemPrompt}
        systemPrompt={systemPrompt}
      />
    </div>
  );
}
