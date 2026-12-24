import { thinkingRequest, assistantHistory } from '../lib/thinking';
import { audioRequest, formatCurl } from '../lib/playgroundProtocol';

const CURL_SUPPORTED_MODALITIES = new Set([
  'audio_transcription', 'chat', 'images', 'audio_speech', 'embeddings', 'rerank', 'videos',
]);

function getUnsupportedReasonFor(playModality, isZh) {
  if (CURL_SUPPORTED_MODALITIES.has(playModality)) return '';
  return isZh
    ? '该模态在本面板尚未提供请求参数，无法生成可复现的 cURL'
    : 'This modality exposes no request parameters here, so a reproducible cURL cannot be generated';
}

function createChatPayload(targetModel, payloadMessages, opts) {
  const body = {
    model: targetModel,
    ...thinkingRequest(opts.thinkingCapabilities[targetModel], opts.thinkingByModel[targetModel]),
    ...(opts.playStream ? { stream_options: { include_usage: true } } : {}),
    messages: payloadMessages,
    temperature: opts.temperature,
    stream: opts.playStream,
  };
  const parsedTokens = parseInt(opts.maxTokens, 10);
  if (!isNaN(parsedTokens) && parsedTokens > 0) {
    body.max_tokens = parsedTokens;
  }
  return { method: 'POST', path: '/v1/chat/completions', body };
}

function createCopyCurlHandler({
  playModality, isZh, sttModel, sttLanguage, chatInput, messages, playMode, arenaModelB,
  playModel, playStream, selectedKeyObj, copyToClipboard, builders,
}) {
  return () => {
    if (getUnsupportedReasonFor(playModality, isZh)) return;
    const single = {
      audio_transcription: () => audioRequest('/v1/audio/transcriptions', sttModel, null, sttLanguage),
      images: builders.buildImageRequest,
      embeddings: builders.buildEmbeddingRequest,
      rerank: builders.buildRerankRequest,
      videos: builders.buildVideoRequest,
    }[playModality];
    let calls;
    if (playModality === 'chat') {
      const pending = chatInput.trim();
      const history = pending ? [...messages, { role: 'user', content: pending }] : messages;
      const targets = playMode === 'arena' && arenaModelB && arenaModelB !== playModel ? [playModel, arenaModelB] : [playModel];
      calls = targets.map((m) => ({
        request: builders.buildChatRequest(m, builders.withSystemPrompt(history, m)),
        flags: playStream ? '-N' : '',
      }));
    } else {
      calls = [{ request: (single || builders.buildTtsRequest)(), flags: '' }];
    }
    const tenant = selectedKeyObj?.tenant_id;
    const tenantNote = tenant ? `# tenant: ${tenant}\n` : '';
    copyToClipboard(`${tenantNote}${calls.map((c) => formatCurl(c.request, c.flags)).join('\n\n')}`, 'cURL');
  };
}

const checkIsAbortError = (e) => !!e && (e.name === 'AbortError' || e.code === 20);

function stopInFlightGeneration(abortRef, setPlayStopped) {
  const controller = abortRef.current;
  if (!controller) return;
  setPlayStopped(true);
  try {
    controller.abort();
  } catch (e) {
    // Already settled — nothing left to cancel.
  }
}

export default function usePlaygroundRequests({
  sttModel, sttLanguage, abortRef, arenaModelB, chatInput, copyToClipboard, embedInput, embedModel, imgModel, imgPrompt, imgQuality,
  imgSize, isZh, maxTokens, messages, playModality, playMode, playModel, playStream, rerankDocs, rerankModel,
  rerankQuery, selectedKeyObj, setPlayStopped, systemPrompt, temperature, thinkingByModel,
  thinkingCapabilities, ttsInput, ttsModel, ttsSpeed, ttsVoice, videoModel, videoPrompt
}) {
  const buildHeaders = () => ({ 'Content-Type': 'application/json' });
  const buildVideoRequest = () => ({ method: 'POST', path: '/v1/videos/generations', body: { model: videoModel, prompt: videoPrompt } });
  const buildEmbeddingRequest = () => ({
    method: 'POST',
    path: '/v1/embeddings',
    // One line per input keeps batch embedding reproducible and obvious.
    body: { model: embedModel, input: embedInput.split('\n').map((t) => t.trim()).filter(Boolean) },
  });
  const buildRerankRequest = () => ({
    method: 'POST',
    path: '/v1/rerank',
    body: { model: rerankModel, query: rerankQuery, documents: rerankDocs.split('\n').map((t) => t.trim()).filter(Boolean), top_n: 3, return_documents: true },
  });
  const withSystemPrompt = (msgs, targetModel = playModel) => [
    ...(systemPrompt.trim() ? [{ role: 'system', content: systemPrompt.trim() }] : []),
    ...msgs.map((message) => assistantHistory(message, false, targetModel)),
  ];
  const buildChatRequest = (targetModel, payloadMessages) => createChatPayload(targetModel, payloadMessages, {
    thinkingCapabilities, thinkingByModel, playStream, temperature, maxTokens,
  });
  const buildImageRequest = () => ({ method: 'POST', path: '/v1/images/generations', body: { model: imgModel, prompt: imgPrompt, size: imgSize, quality: imgQuality } });
  const buildTtsRequest = () => ({ method: 'POST', path: '/v1/audio/speech', body: { model: ttsModel, input: ttsInput, voice: ttsVoice, speed: ttsSpeed, response_format: 'mp3' } });
  const handleStopGeneration = () => stopInFlightGeneration(abortRef, setPlayStopped);
  const getCurlUnsupportedReason = () => getUnsupportedReasonFor(playModality, isZh);
  const handleCopyCurl = createCopyCurlHandler({
    playModality, isZh, sttModel, sttLanguage, chatInput, messages, playMode, arenaModelB,
    playModel, playStream, selectedKeyObj, copyToClipboard,
    builders: { buildImageRequest, buildEmbeddingRequest, buildRerankRequest, buildVideoRequest, buildChatRequest, withSystemPrompt, buildTtsRequest },
  });
  return {
    buildChatRequest, buildEmbeddingRequest, buildHeaders, buildImageRequest, buildRerankRequest,
    buildTtsRequest, buildVideoRequest, getCurlUnsupportedReason, handleCopyCurl, handleStopGeneration,
    isAbortError: checkIsAbortError, withSystemPrompt,
  };
}
