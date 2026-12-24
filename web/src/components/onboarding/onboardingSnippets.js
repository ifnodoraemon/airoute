import { API_KEY_PLACEHOLDER } from '../../lib/apiKey';

export const SNIPPET_TABS = [
  { id: 'python', label: 'Python SDK' },
  { id: 'typescript', label: 'TypeScript / Node' },
  { id: 'curl', label: 'cURL' },
  { id: 'claude', label: 'Claude SDK' },
];

export function getProtocolOptions(isZh) {
  return [
    { id: 'openai', label: isZh ? 'OpenAI 官方协议' : 'OpenAI Standard', sub: '/v1/chat/completions' },
    { id: 'claude', label: 'Claude Messages', sub: '/v1/messages' },
    { id: 'gemini', label: 'Google Gemini', sub: '/v1beta/models/*' },
  ];
}

// SDK samples use placeholders; interactive probes use the login session.
export function buildOnboardingProbe(protocol, model, isZh, apiKey = API_KEY_PLACEHOLDER) {
  const probeText = isZh ? 'Ping: 首次接入握手测试' : 'Ping: First handshake probe';
  if (protocol === 'claude') {
    return {
      path: '/v1/messages',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
      body: { model, messages: [{ role: 'user', content: probeText }], max_tokens: 30 },
    };
  }
  if (protocol === 'gemini') {
    return {
      path: `/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      headers: { 'x-goog-api-key': apiKey },
      body: {
        contents: [{ role: 'user', parts: [{ text: probeText }] }],
        generationConfig: { maxOutputTokens: 30 },
      },
    };
  }
  return {
    path: '/v1/chat/completions',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: { model, messages: [{ role: 'user', content: probeText }], max_tokens: 30, stream: false },
  };
}

export function extractProbeReply(protocol, data) {
  if (protocol === 'claude') {
    return data.content?.map((part) => part.text || '').join('');
  }
  if (protocol === 'gemini') {
    return data.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('');
  }
  return data.choices?.[0]?.message?.content;
}

function buildPythonSnippet(origin, model, apiKey) {
  return `from openai import OpenAI

client = OpenAI(
    base_url="${origin}/v1",
    api_key="${apiKey}",
)

response = client.chat.completions.create(
    model="${model}",
    messages=[
        {"role": "user", "content": "Hello Airoute!"}
    ],
    stream=True
)

for chunk in response:
    print(chunk.choices[0].delta.content or "", end="")
`;
}

function buildTypeScriptSnippet(origin, model, apiKey) {
  return `import OpenAI from "openai";

const client = new OpenAI({
  baseURL: "${origin}/v1",
  apiKey: "${apiKey}",
});

async function main() {
  const stream = await client.chat.completions.create({
    model: "${model}",
    messages: [{ role: "user", content: "Hello Airoute!" }],
    stream: true,
  });

  for await (const chunk of stream) {
    process.stdout.write(chunk.choices[0]?.delta?.content || "");
  }
}

main();
`;
}

function buildClaudeSnippet(origin, model, apiKey) {
  return `import anthropic

client = anthropic.Anthropic(
    base_url="${origin}",
    api_key="${apiKey}",
)

message = client.messages.create(
    model="${model}",
    max_tokens=1024,
    messages=[
        {"role": "user", "content": "Hello Airoute from Claude SDK!"}
    ]
)
print(message.content[0].text)
`;
}

// Copyable samples contain only placeholders. The live probe never needs the
// API-key secret: the server resolves the selected ID under the login session.
export function buildOnboardingSnippets({
  origin,
  protocol,
  model,
  isZh,
  apiKey = API_KEY_PLACEHOLDER,
}) {
  const snippetProbe = buildOnboardingProbe(protocol, model, isZh, apiKey);
  const headerFlags = Object.entries(snippetProbe.headers)
    .map(([name, value]) => `  -H "${name}: ${value}" \\`)
    .join('\n');

  return {
    python: buildPythonSnippet(origin, model, apiKey),
    typescript: buildTypeScriptSnippet(origin, model, apiKey),
    curl: `curl -X POST "${origin}${snippetProbe.path}" \\
  -H "Content-Type: application/json" \\
${headerFlags}
  -d '${JSON.stringify(snippetProbe.body, null, 2)}'`,
    claude: buildClaudeSnippet(origin, model, apiKey),
  };
}
