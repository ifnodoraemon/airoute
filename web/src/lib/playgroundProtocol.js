import { getGatewayOrigin } from '../config';
import { API_KEY_PLACEHOLDER } from '../lib/apiKey';

const shellQuote = (value) => `'${String(value).replace(/'/g, "'\\''")}'`;

export function formatCurl(request, extraFlags) {
  const multipart = request.body instanceof FormData;
  const lines = [
    `curl -X ${request.method} "${getGatewayOrigin()}${request.path}"`,
    ...(multipart ? [] : ['  -H "Content-Type: application/json"']),
    `  -H "Authorization: Bearer ${API_KEY_PLACEHOLDER}"`,
  ];
  for (const [name, value] of Object.entries(request.headers || {})) {
    lines.push(`  -H ${shellQuote(name + ': ' + value)}`);
  }
  if (extraFlags) lines.push(`  ${extraFlags}`);
  if (multipart) {
    lines.push("  -F 'file=@/path/to/audio.mp3'");
    for (const [name, value] of request.body.entries()) {
      if (name !== 'file') lines.push(`  --form-string ${shellQuote(name + '=' + value)}`);
    }
  } else lines.push(`  -d ${shellQuote(JSON.stringify(request.body))}`);
  return lines.join(' \\\n');
}

export function audioRequest(path, model, file, language = '') {
  const body = new FormData();
  if (file) body.append('file', file);
  body.append('model', model);
  if (language.trim()) body.append('language', language.trim());
  return { method: 'POST', path, body };
}

export function protocolRequest(protocol, model, input, file) {
  const method = 'POST';
  switch (protocol) {
    case 'audio_translation':
      return audioRequest('/v1/audio/translations', model, file);
    case 'moderation':
      return { method, path: '/v1/moderations', body: { model, input } };
    case 'responses':
      return { method, path: '/v1/responses', body: { model, input, stream: false } };
    case 'messages':
      return {
        method, path: '/v1/messages', headers: { 'anthropic-version': '2023-06-01' },
        body: { model, max_tokens: 1024, messages: [{ role: 'user', content: input }] },
      };
  }
}
