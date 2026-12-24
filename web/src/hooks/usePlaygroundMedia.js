import { audioRequest } from '../lib/playgroundProtocol';
import { consoleFetch } from '../api/console';

async function runMediaRequest({
  abortRef, keyId, fetchOptions, isAbortError, setPlayDurationMs,
  setPlayLoading, setPlayStopped, showToast, resetResult, handleResponse,
}) {
  setPlayLoading(true);
  setPlayStopped(false);
  resetResult();
  const controller = new AbortController();
  abortRef.current = controller;
  const start = Date.now();
  try {
    const res = await consoleFetch(fetchOptions.path, keyId, {
      ...fetchOptions.init,
      signal: controller.signal,
    });
    await handleResponse(res, start);
  } catch (e) {
    if (!isAbortError(e) && showToast) showToast(e.message, 'error');
  } finally {
    setPlayLoading(false);
    abortRef.current = null;
  }
}

async function runVideoRequest({
  abortRef, credentials, buildHeaders, buildVideoRequest, isAbortError,
  setPlayDurationMs, setPlayLoading, setPlayStopped, setVideoResult,
}) {
  setPlayLoading(true);
  setPlayStopped(false);
  setVideoResult({ keyId: credentials.keyId, submitting: true });
  const controller = new AbortController();
  abortRef.current = controller;
  const start = Date.now();
  try {
    const request = buildVideoRequest();
    const res = await consoleFetch(request.path, credentials.keyId, {
      method: request.method,
      headers: buildHeaders(),
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => null);
    controller.signal.throwIfAborted();
    setPlayDurationMs(Date.now() - start);
    if (!res.ok || !data) throw new Error(data?.error?.message || `Video request failed (HTTP ${res.status})`);
    setVideoResult({ keyId: credentials.keyId, data, model: request.body.model, start });
  } catch (e) {
    setVideoResult(isAbortError(e) ? null : { keyId: credentials.keyId, error: e.message, start });
  } finally {
    if (abortRef.current === controller) {
      setPlayLoading(false);
      abortRef.current = null;
    }
  }
}

function buildJsonInit(request, buildHeaders) {
  return {
    path: request.path,
    init: {
      method: request.method,
      headers: buildHeaders(),
      body: JSON.stringify(request.body),
    },
  };
}

function createImageHandler(opts, shared) {
  return async () => {
    const credentials = opts.resolveCallCredentials('images', [opts.imgModel]);
    if (!credentials) return;
    await runMediaRequest({
      ...shared, keyId: credentials.keyId, fetchOptions: buildJsonInit(opts.buildImageRequest(), opts.buildHeaders),
      resetResult: () => opts.setImgResult(null),
      handleResponse: async (res, start) => {
        const data = await res.json();
        opts.setPlayDurationMs(Date.now() - start);
        if (res.ok && data.data && data.data[0]) opts.setImgResult(data.data[0]);
        else if (opts.showToast) opts.showToast(opts.isZh ? `绘图失败: ${data.error?.message || '未知错误'}` : `Image generation failed: ${data.error?.message || 'Unknown error'}`, 'error');
      },
    });
  };
}

function createTtsHandler(opts, shared) {
  return async () => {
    const credentials = opts.resolveCallCredentials('audio_speech', [opts.ttsModel]);
    if (!credentials) return;
    await runMediaRequest({
      ...shared, keyId: credentials.keyId, fetchOptions: buildJsonInit(opts.buildTtsRequest(), opts.buildHeaders),
      resetResult: () => opts.setTtsAudioUrl(null),
      handleResponse: async (res, start) => {
        opts.setPlayDurationMs(Date.now() - start);
        if (res.ok) {
          const url = URL.createObjectURL(await res.blob());
          // Release previous audio object URL to avoid leaking memory on every synthesis.
          opts.setTtsAudioUrl((prev) => { if (prev) URL.revokeObjectURL(prev); return url; });
        } else {
          const err = await res.json().catch(() => ({}));
          if (opts.showToast) opts.showToast(opts.isZh ? `TTS 失败: ${err.error?.message || '未知错误'}` : `TTS failed: ${err.error?.message || 'Unknown error'}`, 'error');
        }
      },
    });
  };
}

function createTranscribeHandler(opts, shared) {
  return async () => {
    if (!opts.sttFile) {
      if (opts.showToast) opts.showToast(opts.isZh ? '请先选择音频文件' : 'Please choose an audio file first', 'warning');
      return;
    }
    const credentials = opts.resolveCallCredentials('audio_transcription', [opts.sttModel]);
    if (!credentials) return;
    const request = audioRequest('/v1/audio/transcriptions', opts.sttModel, opts.sttFile, opts.sttLanguage);
    await runMediaRequest({
      ...shared, keyId: credentials.keyId, fetchOptions: { path: request.path, init: { method: request.method, body: request.body } },
      resetResult: () => opts.setSttResult(null),
      handleResponse: async (res, start) => {
        const data = await res.json().catch(() => ({}));
        opts.setPlayDurationMs(Date.now() - start);
        if (res.ok) opts.setSttResult(data.text || '');
        else if (opts.showToast) opts.showToast(opts.isZh ? `转写失败: ${data.error?.message || res.statusText}` : `Transcription failed: ${data.error?.message || res.statusText}`, 'error');
      },
    });
  };
}

function createJsonResultHandler({ modality, model, buildRequest, resetResult, setResult, zhLabel, enLabel }, opts, shared) {
  return async () => {
    const credentials = opts.resolveCallCredentials(modality, [model]);
    if (!credentials) return;
    await runMediaRequest({
      ...shared, keyId: credentials.keyId, fetchOptions: buildJsonInit(buildRequest(), opts.buildHeaders),
      resetResult,
      handleResponse: async (res, start) => {
        const data = await res.json().catch(() => ({}));
        opts.setPlayDurationMs(Date.now() - start);
        if (res.ok) setResult(data);
        else if (opts.showToast) opts.showToast(opts.isZh ? `${zhLabel}失败: ${data.error?.message || res.statusText}` : `${enLabel} failed: ${data.error?.message || res.statusText}`, 'error');
      },
    });
  };
}

export default function usePlaygroundMedia(opts) {
  const shared = {
    abortRef: opts.abortRef, isAbortError: opts.isAbortError, setPlayDurationMs: opts.setPlayDurationMs,
    setPlayLoading: opts.setPlayLoading, setPlayStopped: opts.setPlayStopped, showToast: opts.showToast,
  };
  // Video generation: returns a finished asset or an async task id polled via /v1/videos/tasks/{id}.
  const handleGenerateVideo = async () => {
    const credentials = opts.resolveCallCredentials('videos', [opts.videoModel]);
    if (!credentials) return;
    await runVideoRequest({
      abortRef: opts.abortRef, credentials, buildHeaders: opts.buildHeaders,
      buildVideoRequest: opts.buildVideoRequest, isAbortError: opts.isAbortError,
      setPlayDurationMs: opts.setPlayDurationMs, setPlayLoading: opts.setPlayLoading,
      setPlayStopped: opts.setPlayStopped, setVideoResult: opts.setVideoResult,
    });
  };
  return {
    handleGenerateImage: createImageHandler(opts, shared),
    handleGenerateTTS: createTtsHandler(opts, shared),
    handleTranscribe: createTranscribeHandler(opts, shared),
    handleGenerateVideo,
    handleEmbed: createJsonResultHandler({
      modality: 'embeddings', model: opts.embedModel, buildRequest: opts.buildEmbeddingRequest,
      resetResult: () => opts.setEmbedResult(null), setResult: opts.setEmbedResult,
      zhLabel: '向量化', enLabel: 'Embedding',
    }, opts, shared),
    handleRerank: createJsonResultHandler({
      modality: 'rerank', model: opts.rerankModel, buildRequest: opts.buildRerankRequest,
      resetResult: () => opts.setRerankResult(null), setResult: opts.setRerankResult,
      zhLabel: '重排', enLabel: 'Rerank',
    }, opts, shared),
  };
}
