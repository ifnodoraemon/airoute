// Integration code snippet generators for QuickStartModal.

function buildPythonSnippet({ baseUrl, keyStr, model }) {
  return `from openai import OpenAI

client = OpenAI(
    base_url="${baseUrl}",
    api_key="${keyStr}"
)

# 1. 聊天补全 (OpenAI / DeepSeek / Claude / Gemini 统一协议)
response = client.chat.completions.create(
    model="${model}",
    messages=[
        {"role": "system", "content": "You are a helpful coding assistant."},
        {"role": "user", "content": "用 Go 实现快速排序"}
    ],
    stream=True
)

for chunk in response:
    content = chunk.choices[0].delta.content or ""
    print(content, end="", flush=True)

# 2. 官方新代智能体 Responses API (/v1/responses)
# resp = client.responses.create(
#     model="${model}",
#     input="分析微服务与单体架构的选型考量",
#     instructions="You are an enterprise system architect."
# )
# print(resp.output[0].content[0].text)
`;
}

function buildCurlSnippet({ baseUrl, keyStr, model }) {
  return `# 1. 测试 Chat Completions (对话流式补全)
curl -X POST "${baseUrl}/chat/completions" \\
  -H "Authorization: Bearer ${keyStr}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "messages": [{"role": "user", "content": "你好，请做个自我介绍"}],
    "stream": true
  }'

# 2. 测试 OpenAI Responses API (新代智能体协议 /v1/responses)
curl -X POST "${baseUrl}/responses" \\
  -H "Authorization: Bearer ${keyStr}" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "${model}",
    "input": "请用一句话介绍微服务网关的核心价值",
    "instructions": "You are an infrastructure expert.",
    "stream": true
  }'

# 3. 探测已挂载模型列表
curl -X GET "${baseUrl}/models" \\
  -H "Authorization: Bearer ${keyStr}"
`;
}

function buildNodeSnippet({ baseUrl, keyStr, model }) {
  return `import OpenAI from "openai";

const openai = new OpenAI({
  baseURL: "${baseUrl}",
  apiKey: "${keyStr}",
});

async function main() {
  const stream = await openai.chat.completions.create({
    model: "${model}",
    messages: [{ role: "user", content: "解释量子计算的基本原理" }],
    stream: true,
  });

  for await (const chunk of stream) {
    process.stdout.write(chunk.choices[0]?.delta?.content || "");
  }
}

main();
`;
}

function buildCursorSnippet({ baseUrl, keyStr, chatModels }) {
  return `# ==============================================================================
# Cursor IDE AI 编程助手开箱配置指南
# ==============================================================================

# 步骤 1：打开 Cursor 设置 (Settings -> Models)
# 步骤 2：开启 "OpenAI API Key" 并配置自定义 Base URL：
Override OpenAI Base URL: ${baseUrl}
API Key: ${keyStr}

# 步骤 3：在模型列表中添加当前网关已启用的模型：
${chatModels.map(name => '# - ' + name).join('\n') || '# 暂无可用模型'}

# 步骤 4：(推荐) 在项目根目录创建 .cursorrules 注入网关规则：
# """
# All LLM completions route through high-availability gateway (Airoute).
# Zero-hallucination principle: Keep code accurate and self-contained.
# """
`;
}

function buildClaudeSnippet({ origin, keyStr }) {
  return `# ==============================================================================
# 1. Claude Code CLI 终端配置 (Anthropic 协议透明分发)
# ==============================================================================
export ANTHROPIC_BASE_URL="${origin}"
export ANTHROPIC_API_KEY="${keyStr}"

# 终端直接启动
claude

# ==============================================================================
# 2. Claude Desktop MCP 配置 (~/.config/Claude/claude_desktop_config.json)
# ==============================================================================
# {
#   "mcpServers": {
#     "airoute-gateway": {
#       "command": "npx",
#       "args": ["-y", "@modelcontextprotocol/server-fetch"],
#       "env": {
#         "AIROUTE_BASE_URL": "${origin}",
#         "AIROUTE_API_KEY": "${keyStr}"
#       }
#     }
#   }
# }
`;
}

function buildLangchainSnippet({ baseUrl, keyStr, model }) {
  return `# ==============================================================================
# LangChain & LlamaIndex AI 智能体框架调用示例
# ==============================================================================
from langchain_openai import ChatOpenAI
from langchain_core.messages import HumanMessage, SystemMessage

# 初始化模型客户端 (经由 Airoute 自适应负载均衡与断路器调度)
llm = ChatOpenAI(
    base_url="${baseUrl}",
    api_key="${keyStr}",
    model="${model}",
    temperature=0.3,
    streaming=True
)

messages = [
    SystemMessage(content="You are an enterprise AI system architect."),
    HumanMessage(content="请比较双活负载均衡与主备故障转移的权衡考量。")
]

# 流式生成推导
for chunk in llm.stream(messages):
    print(chunk.content, end="", flush=True)
`;
}

function buildDesktopClientSnippet({ baseUrl, keyStr, model }) {
  return `# 常用第三方客户端配置指南 (NextChat / Chatbox / LobeChat / Cherry Studio)
# 
# 1. 接口地址 (API Host / Base URL):
#    ${baseUrl}
# 
# 2. API 访问密钥 (API Key):
#    ${keyStr}
# 
# 3. 自定义模型列表:
#    在客户端模型设置中填入当前网关已启用的模型名称 (例如 ${model})
# 
# 4. 特色体验:
#    网关原生支持 DeepSeek-R1 思维链流式展开与全双工协议转换。
`;
}

const SNIPPET_BUILDERS = {
  cursor: buildCursorSnippet,
  claude: buildClaudeSnippet,
  langchain: buildLangchainSnippet,
  python: buildPythonSnippet,
  curl: buildCurlSnippet,
  node: buildNodeSnippet,
  client: buildDesktopClientSnippet,
};

export function getQuickStartSnippet(activeTab, params) {
  const builder = SNIPPET_BUILDERS[activeTab] || buildCursorSnippet;
  return builder(params);
}
