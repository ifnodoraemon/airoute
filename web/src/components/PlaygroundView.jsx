import usePlaygroundMedia from '../hooks/usePlaygroundMedia';
import usePlaygroundChat from '../hooks/usePlaygroundChat';
import usePlaygroundRequests from '../hooks/usePlaygroundRequests';
import usePlaygroundPrompts from '../hooks/usePlaygroundPrompts';
import usePlaygroundState from '../hooks/usePlaygroundState';
import usePlaygroundCatalog from '../hooks/usePlaygroundCatalog';
import PlaygroundParameters from './PlaygroundParameters';
import PlaygroundResults from './PlaygroundResults';
import PlaygroundModalityBar from './PlaygroundModalityBar';

import { Key } from 'lucide-react';

import PlaygroundProtocol from './PlaygroundProtocol';
import GeminiPlayground from './GeminiPlayground';

import { availableKeyModels } from '../lib/keyModels';
import { keyDisplayRef } from '../lib/apiKey';

function usePlaygroundRunners({ catalog, state, isZh, showToast, thinkingCapabilities }) {
  const prompts = usePlaygroundPrompts({
    chatInput: state.chatInput, chatInputRef: state.chatInputRef, isZh, playModality: catalog.playModality,
    setChatInput: state.setChatInput, setShowSystemPrompt: state.setShowSystemPrompt,
    setSystemPrompt: state.setSystemPrompt, showToast, systemPrompt: state.systemPrompt,
  });
  const requests = usePlaygroundRequests({
    sttModel: state.sttModel, sttLanguage: state.sttLanguage, abortRef: state.abortRef,
    arenaModelB: catalog.arenaModelB, chatInput: state.chatInput, copyToClipboard: prompts.copyToClipboard,
    embedInput: state.embedInput, embedModel: state.embedModel, imgModel: state.imgModel,
    imgPrompt: state.imgPrompt, imgQuality: state.imgQuality, imgSize: state.imgSize, isZh,
    maxTokens: state.maxTokens, messages: state.messages, playModality: catalog.playModality,
    playMode: catalog.playMode, playModel: catalog.playModel, playStream: state.playStream,
    rerankDocs: state.rerankDocs, rerankModel: state.rerankModel, rerankQuery: state.rerankQuery,
    selectedKeyObj: catalog.selectedKeyObj, setPlayStopped: state.setPlayStopped,
    systemPrompt: state.systemPrompt, temperature: state.temperature, thinkingByModel: state.thinkingByModel,
    thinkingCapabilities, ttsInput: state.ttsInput, ttsModel: state.ttsModel, ttsSpeed: state.ttsSpeed,
    ttsVoice: state.ttsVoice, videoModel: state.videoModel, videoPrompt: state.videoPrompt,
  });
  const chat = usePlaygroundChat({
    abortRef: state.abortRef, arenaModelB: catalog.arenaModelB, buildChatRequest: requests.buildChatRequest,
    buildHeaders: requests.buildHeaders, chatInput: state.chatInput, isAbortError: requests.isAbortError,
    messages: state.messages, playMode: catalog.playMode, playModel: catalog.playModel,
    playStream: state.playStream, resolveCallCredentials: catalog.resolveCallCredentials,
    setArenaDurationB: state.setArenaDurationB, setArenaOutputB: state.setArenaOutputB,
    setArenaReasoningB: state.setArenaReasoningB, setArenaTTFTB: state.setArenaTTFTB,
    setArenaThinkingB: state.setArenaThinkingB, setArenaTokensPerSecB: state.setArenaTokensPerSecB,
    setChatInput: state.setChatInput, setMessages: state.setMessages, setPlayDurationMs: state.setPlayDurationMs,
    setPlayLoading: state.setPlayLoading, setPlayOutput: state.setPlayOutput,
    setPlayReasoningOutput: state.setPlayReasoningOutput, setPlayStopped: state.setPlayStopped,
    setPlayTTFTMs: state.setPlayTTFTMs, setPlayThinking: state.setPlayThinking,
    setPlayTokensPerSec: state.setPlayTokensPerSec, showToast, withSystemPrompt: requests.withSystemPrompt,
  });
  const media = usePlaygroundMedia({
    abortRef: state.abortRef, buildEmbeddingRequest: requests.buildEmbeddingRequest,
    buildHeaders: requests.buildHeaders, buildImageRequest: requests.buildImageRequest,
    buildRerankRequest: requests.buildRerankRequest, buildTtsRequest: requests.buildTtsRequest,
    buildVideoRequest: requests.buildVideoRequest, embedModel: state.embedModel, imgModel: state.imgModel,
    isAbortError: requests.isAbortError, isZh, rerankModel: state.rerankModel,
    resolveCallCredentials: catalog.resolveCallCredentials, setEmbedResult: state.setEmbedResult,
    setImgResult: state.setImgResult, setPlayDurationMs: state.setPlayDurationMs,
    setPlayLoading: state.setPlayLoading, setPlayStopped: state.setPlayStopped,
    setRerankResult: state.setRerankResult, setSttResult: state.setSttResult,
    setTtsAudioUrl: state.setTtsAudioUrl, setVideoResult: state.setVideoResult, showToast,
    sttFile: state.sttFile, sttLanguage: state.sttLanguage, sttModel: state.sttModel,
    ttsModel: state.ttsModel, videoModel: state.videoModel,
  });
  return { prompts, requests, chat, media };
}

function PlaygroundMainGrid({ catalog, state, runners, isZh, lang, thinkingCapabilities }) {
  const { prompts, requests, chat, media } = runners;
  const curlUnsupportedReason = requests.getCurlUnsupportedReason();
  return (
    <div className={`grid grid-cols-1 lg:grid-cols-3 gap-6 ${catalog.playModality === 'gemini' ? 'hidden' : ''}`}>
      <PlaygroundParameters
        {...catalog} {...state}
        handleEmbed={media.handleEmbed} handleGenerateImage={media.handleGenerateImage}
        handleGenerateTTS={media.handleGenerateTTS} handleGenerateVideo={media.handleGenerateVideo}
        handleOptimizeSystemPrompt={prompts.handleOptimizeSystemPrompt}
        handleRerank={media.handleRerank} handleTranscribe={media.handleTranscribe}
        isZh={isZh} lang={lang} thinkingCapabilities={thinkingCapabilities}
      />
      <PlaygroundResults
        {...catalog} {...state}
        curlUnsupportedReason={curlUnsupportedReason}
        handleCopyCurl={requests.handleCopyCurl}
        handleOptimizeChatInput={prompts.handleOptimizeChatInput}
        handleRunChat={chat.handleRunChat}
        handleStopGeneration={requests.handleStopGeneration}
        isZh={isZh} lang={lang}
      />
    </div>
  );
}

export default function PlaygroundView({
  keys = [], models = [], thinkingCapabilities = {}, modelRoutes = [], prices = [],
  showToast, initialModel = '', initialModality = 'chat', initialScenario = null, onCreateKey, lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const catalog = usePlaygroundCatalog({ initialModality, initialModel, isZh, keys, modelRoutes, models, prices, showToast });
  const state = usePlaygroundState({
    arenaModelB: catalog.arenaModelB, chatModels: catalog.chatModels, embedModels: catalog.embedModels,
    imgModels: catalog.imgModels, initialModality, initialModel, initialScenario, isZh,
    playModel: catalog.playModel, rerankModels: catalog.rerankModels, setArenaModelB: catalog.setArenaModelB,
    setPlayModality: catalog.setPlayModality, setPlayModel: catalog.setPlayModel,
    sttModels: catalog.sttModels, ttsModels: catalog.ttsModels, videoModels: catalog.videoModels,
  });
  const runners = usePlaygroundRunners({ catalog, state, isZh, showToast, thinkingCapabilities });
  const isProtocolTab = ['responses', 'messages', 'audio_translation', 'moderation'].includes(catalog.playModality);

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <div>
        <h1 className="ui-page-title">{isZh ? '调试演练' : 'Playground'}</h1>
        <p className="ui-page-subtitle">{isZh ? '多模态请求调试、流式输出与双模型对比' : 'Multimodal request testing, streaming output and model arena'}</p>
      </div>
      <PlaygroundModalityBar
        isZh={isZh} playModality={catalog.playModality} playMode={catalog.playMode}
        setPlayModality={catalog.setPlayModality} setPlayMode={catalog.setPlayMode}
        setPlayStopped={state.setPlayStopped}
      />
      <PlaygroundKeySelect
        contextKeys={catalog.contextKeys} isZh={isZh} onCreateKey={onCreateKey}
        playLoading={state.playLoading} selectedKeyId={catalog.selectedKeyId}
        setSelectedKeyId={catalog.setSelectedKeyId}
      />
      {catalog.playModality === 'gemini' && (
        <GeminiPlayground
          thinkingCapabilities={thinkingCapabilities}
          models={availableKeyModels(catalog.selectedKeyObj, models)}
          resolveCredentials={catalog.resolveCallCredentials}
          lang={lang} showToast={showToast}
        />
      )}
      {isProtocolTab ? (
        <PlaygroundProtocol
          key={`${catalog.playModality}-${catalog.selectedKeyId}`}
          playModality={catalog.playModality} getPlaygroundModels={catalog.getPlaygroundModels}
          initialModel={initialModel} resolveCallCredentials={catalog.resolveCallCredentials}
          isZh={isZh} copyToClipboard={runners.prompts.copyToClipboard} playLoading={state.playLoading}
        />
      ) : (
        <PlaygroundMainGrid catalog={catalog} state={state} runners={runners} isZh={isZh} lang={lang} thinkingCapabilities={thinkingCapabilities} />
      )}
    </div>
  );
}

function PlaygroundKeySelect({ contextKeys, isZh, onCreateKey, playLoading, selectedKeyId, setSelectedKeyId }) {
  return (
    <div className="ui-card flex flex-col md:flex-row md:items-center gap-2.5 p-3.5">
      <label className="text-xs font-medium text-primary flex items-center gap-1.5 shrink-0" htmlFor="playground-key">
        <Key className="w-3.5 h-3.5 text-brand-active" />
        {isZh ? 'API 访问密钥' : 'API Key'}
      </label>
      <select id="playground-key" value={selectedKeyId} onChange={e => setSelectedKeyId(e.target.value)}
        disabled={!contextKeys.length || playLoading} className="ui-field ui-field-sm font-mono md:max-w-sm"
        aria-label={isZh ? '选择 API 访问密钥' : 'Select API key'}>
        {!contextKeys.length && <option value="">{isZh ? '暂无可用密钥' : 'No active keys'}</option>}
        {contextKeys.map(k => <option key={k.id} value={String(k.id)}>{k.tenant_id ? `${k.tenant_id} - ` : ''}{keyDisplayRef(k)}</option>)}
      </select>
      <p className="ui-meta md:ml-auto">
        {selectedKeyId
          ? (isZh ? '权限、额度和计费组跟随所选密钥' : 'Access, quota and billing follow the selected key')
          : (isZh ? '创建访问密钥后即可开始调试' : 'Create an API key to start testing')}
      </p>
      {!selectedKeyId && onCreateKey && <button type="button" className="ui-btn-secondary ui-btn-sm shrink-0" onClick={onCreateKey}>{isZh ? '创建访问密钥' : 'Create API key'}</button>}
    </div>
  );
}
