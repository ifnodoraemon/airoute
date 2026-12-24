import { Sparkles } from 'lucide-react';
import PlaygroundImageControls from './PlaygroundImageControls';
import PlaygroundSpeechControls from './PlaygroundSpeechControls';
import {
  ChatParametersSection,
  EmbeddingsParametersSection,
  PlaygroundTelemetryFooter,
  RerankParametersSection,
  SttParametersSection,
  VideoParametersSection,
} from './PlaygroundParametersSections';

export default function PlaygroundParameters({
  arenaModelB, chatModels, embedInput, embedModel, embedModels, handleEmbed, handleGenerateImage,
  handleGenerateTTS, handleGenerateVideo, handleOptimizeSystemPrompt, handleRerank, handleTranscribe,
  imgModel, imgModels, imgPrompt, imgSize, isZh, lang, maxTokens, playDurationMs, playLoading, playModality,
  playMode, playModel, playStream, playTTFTMs, playTokensPerSec, rerankDocs, rerankModel, rerankModels,
  rerankQuery, setArenaModelB, setEmbedInput, setEmbedModel, setImgModel, setImgPrompt, setImgSize,
  setMaxTokens, setPlayModel, setPlayStream, setRerankDocs, setRerankModel, setRerankQuery,
  setShowSystemPrompt, setSttFile, setSttLanguage, setSttModel, setSystemPrompt, setTemperature,
  setThinkingByModel, setTtsInput, setTtsModel, setTtsVoice, setVideoModel, setVideoPrompt, showSystemPrompt,
  sttFile, sttLanguage, sttModel, sttModels, systemPrompt, temperature, thinkingByModel, thinkingCapabilities,
  ttsInput, ttsModel, ttsModels, ttsVoice, videoModel, videoModels, videoPrompt
}) {
  return (
    <div className="bg-surface border border-light rounded-2xl p-6 space-y-4 shadow-sm h-fit">
      <div className="flex items-center justify-between border-b border-light pb-3">
        <h3 className="font-bold text-primary text-sm flex items-center space-x-2">
          <Sparkles className="w-4 h-4 text-brand-active" />
          <span>{isZh ? '参数配置' : 'Hyperparameters'}</span>
        </h3>
      </div>

      {playModality === 'chat' && (
        <ChatParametersSection {...{
          arenaModelB, chatModels, handleOptimizeSystemPrompt, isZh, lang, maxTokens, playLoading, playMode,
          playModel, playStream, setArenaModelB, setMaxTokens, setPlayModel, setPlayStream, setShowSystemPrompt,
          setSystemPrompt, setTemperature, setThinkingByModel, showSystemPrompt, systemPrompt, temperature,
          thinkingByModel, thinkingCapabilities,
        }} />
      )}
      {playModality === 'images' && (
        <PlaygroundImageControls {...{ handleGenerateImage, imgModel, imgModels, imgPrompt, imgSize, isZh, playLoading, setImgModel, setImgPrompt, setImgSize }} />
      )}
      {playModality === 'audio_speech' && (
        <PlaygroundSpeechControls {...{ handleGenerateTTS, isZh, playLoading, setTtsInput, setTtsModel, setTtsVoice, ttsInput, ttsModel, ttsModels, ttsVoice }} />
      )}
      {playModality === 'audio_transcription' && (
        <SttParametersSection {...{ isZh, sttModel, sttModels, setSttModel, sttFile, setSttFile, sttLanguage, setSttLanguage, handleTranscribe, playLoading }} />
      )}
      {playModality === 'videos' && (
        <VideoParametersSection {...{ isZh, videoModel, videoModels, setVideoModel, videoPrompt, setVideoPrompt, handleGenerateVideo, playLoading }} />
      )}
      {playModality === 'embeddings' && (
        <EmbeddingsParametersSection {...{ isZh, embedModel, embedModels, setEmbedModel, embedInput, setEmbedInput, handleEmbed, playLoading }} />
      )}
      {playModality === 'rerank' && (
        <RerankParametersSection {...{ isZh, rerankModel, rerankModels, setRerankModel, rerankQuery, setRerankQuery, rerankDocs, setRerankDocs, handleRerank, playLoading }} />
      )}

      <PlaygroundTelemetryFooter isZh={isZh} playTTFTMs={playTTFTMs} playDurationMs={playDurationMs} playTokensPerSec={playTokensPerSec} />
    </div>
  );
}
