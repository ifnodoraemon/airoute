import { useEffect, useRef, useState } from 'react';
import { consoleFetch } from '../api/console';
import { formatCurl, protocolRequest } from '../lib/playgroundProtocol';

function useProtocolRun(request, resolveCredentials) {
  const controller = useRef(null);
  const [running, setRunning] = useState(false);
  const [output, setOutput] = useState('');
  useEffect(() => () => controller.current?.abort(), []);

  async function run() {
    const credentials = resolveCredentials();
    if (!credentials || controller.current) return;
    const current = new AbortController();
    controller.current = current;
    setRunning(true);
    setOutput('');
    try {
      const multipart = request.body instanceof FormData;
      const response = await consoleFetch(request.path, credentials.keyId, {
        method: request.method,
        signal: current.signal,
        headers: multipart ? {} : { 'Content-Type': 'application/json', ...request.headers },
        body: multipart ? request.body : JSON.stringify(request.body),
      });
      const text = await response.text();
      let result = text || response.statusText;
      try { result = JSON.stringify(JSON.parse(text), null, 2); } catch { /* Plain text response. */ }
      current.signal.throwIfAborted();
      setOutput(`HTTP ${response.status}\n${result}`);
    } catch (error) {
      if (!current.signal.aborted) setOutput(error.message);
    } finally {
      controller.current = null;
      setRunning(false);
    }
  }
  return { run, stop: () => controller.current?.abort(), running, output };
}

export default function PlaygroundProtocol({
  playModality, getPlaygroundModels, initialModel, resolveCallCredentials, isZh, copyToClipboard, playLoading
}) {
  const audio = playModality === 'audio_translation';
  const modality = audio ? 'audio_transcription' : playModality === 'moderation' ? 'moderation' : 'chat';
  const models = getPlaygroundModels(modality);
  const [selected, setSelected] = useState(initialModel);
  const model = models.includes(selected) ? selected : models[0] || '';
  const [input, setInput] = useState('');
  const [file, setFile] = useState(null);
  const request = protocolRequest(playModality, model, input, file);
  const { run, running, stop, output } = useProtocolRun(request, () => resolveCallCredentials(modality, [model]));
  const canCopy = !!model && (audio || !!input.trim());

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="ui-card space-y-4 p-4">
        <code className="text-xs text-secondary">POST {request.path}</code>
        <label className="block text-sm text-primary">{isZh ? '模型' : 'Model'}
          <select className="ui-field" disabled={running || !model} value={model} onChange={e => setSelected(e.target.value)}>
            {!model && <option value="">{isZh ? '暂无可用模型' : 'No available models'}</option>}
            {models.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
        {audio ? (
          <label className="block text-sm text-primary">{isZh ? '音频文件' : 'Audio file'}
            <input className="ui-field" type="file" accept="audio/*" disabled={running} onChange={e => setFile(e.target.files[0])} />
          </label>
        ) : (
          <label className="block text-sm text-primary">{isZh ? '输入文本' : 'Input text'}
            <textarea className="ui-field" rows={6} disabled={running} value={input} onChange={e => setInput(e.target.value)} />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {running ? <button type="button" className="ui-btn-danger" onClick={stop}>{isZh ? '停止' : 'Stop'}</button>
            : <button type="button" className="ui-btn-primary" disabled={playLoading || !canCopy || (audio && !file)} onClick={run}>
              {isZh ? '发送请求' : 'Send request'}
            </button>}
          <button type="button" className="ui-btn-secondary" disabled={!canCopy} onClick={() => copyToClipboard(formatCurl(request), 'cURL')}>
            {isZh ? '复制 cURL' : 'Copy cURL'}
          </button>
        </div>
      </div>
      <div className="ui-card p-4 lg:col-span-2 min-w-0">
        <h3 className="text-sm font-medium text-primary">{isZh ? '响应' : 'Response'}</h3>
        <pre role="status" className="mt-3 text-xs text-primary whitespace-pre-wrap break-all">
          {running ? (isZh ? '请求中…' : 'Sending…') : output}
        </pre>
      </div>
    </div>
  );
}
