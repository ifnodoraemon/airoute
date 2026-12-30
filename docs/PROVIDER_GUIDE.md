# Downstream Provider Integration Guide

Airoute supports native multi-protocol downstream engines with zero special-casing and automatic capability probing.

---

## 1. Google Gemini (Official Developer API)

- **Provider Type**: `gemini`
- **Base URL**: `https://generativelanguage.googleapis.com`
- **API Key**: Your Google AI Studio API key (`AIzaSy...`)
- **Key Behavior**:
  - Gemini clients use native generateContent / streaming / embeddings without rebuilding vendor payloads. Chat, Responses and Messages clients use explicit translation when no matching native upstream exists.
  - Supports owned Files / cachedContents / batch operations / Interactions and Live WebSocket sessions. Resources and signature references stay on their original upstream credential.
  - Cross-protocol history uses short tool-call references and `extra_content.google.state_ref`; clients must keep at least the relevant reference. Native Gemini history preserves all signed parts directly.
- **Recommended Models**: `gemini-4-argon`, `gemini-3.8-flash`, `gemini-3.5-flash-lite`, `gemini-2.0-flash`

### Vertex AI

Use provider type `vertex` and a Base URL containing the API version, project, location and publisher, for example `https://us-central1-aiplatform.googleapis.com/v1/projects/YOUR_PROJECT/locations/us-central1/publishers/google`. Global endpoints use `https://aiplatform.googleapis.com/v1/projects/YOUR_PROJECT/locations/global/publishers/google`. For configuration-file channels with an empty Base URL, `GOOGLE_CLOUD_PROJECT` and `GOOGLE_CLOUD_LOCATION` (default `global`) supply this information.

Set the credential field to `adc` to use Application Default Credentials, or provide a service-account JSON document. Tokens refresh automatically through Google's OAuth2 library. `bearer:<access-token>` supports a manually managed temporary token. The account needs the appropriate Vertex permissions. Mount the ADC file read-only into **both** gateway containers and set `GOOGLE_APPLICATION_CREDENTIALS` to its container path; a host path by itself is insufficient. Prefer workload identity when available. These variables are passed through the existing Compose `env_file`.

Native generation, streaming, embeddings, counting, model lookup and Live use the project endpoint and bearer authentication. Google Developer-only Files / Interactions / batch APIs remain subject to the upstream's actual support; Vertex is not treated as a Developer API account. For Live, configure a channel timeout long enough for the intended session: the upstream concurrency slot is held for the entire connection. Browser clients use the gateway key, never the upstream key.

---

## 2. Anthropic Claude (Direct Native API)

- **Provider Type**: `anthropic`
- **Base URL**: `https://api.anthropic.com`
- **API Key**: `sk-ant-...`
- **Key Behavior**:
  - Transforms OpenAI Chat Completions requests into native Anthropic Claude Messages payloads.
  - Transforms Anthropic SSE streams back to standard OpenAI chunk deltas or vice versa.
- **Recommended Models**: `claude-opus-5.5`, `claude-sonnet-5.5`, `claude-haiku-5.5`, `claude-3-7-sonnet`

---

## 3. GPUStack (Private Inference Cluster)

- **Provider Type**: `gpustack`
- **Base URL**: `http://<gpustack-host>:<port>/v1-openai`
- **API Key**: `none` or GPUStack user token
- **Auto-Detection**:
  - Clicking **"🔍 智能探测"** in the Web UI immediately extracts all deployed models (e.g. `meta-llama/Llama-3.1-8B-Instruct`, `flux-schnell`, `deepseek-r1`) and binds them to the provider automatically!
- **Multimodal Support**: Native support for LLM Chat, Stable Diffusion / Flux image generation, and audio models deployed in GPUStack.

---

## 4. Sub2API (Aggregator Gateway)

- **Provider Type**: `sub2api`
- **Base URL**: `https://<your-sub2api-domain>/v1`
- **API Key**: Your Sub2API token
- **Protocols Supported**: Chat, Text, Claude, Images, TTS, Whisper STT, Video.
- **Cascading Feature**: Use cascading wildcards like `sub2api/*:*` to pass model requests directly.

---

## 5. vLLM / SGLang / Ollama / Local Engines

- **vLLM / SGLang**: Base URL usually `http://localhost:8000/v1`. Supports ultra-fast continuous batching and SSE streams.
- **Ollama**: Base URL usually `http://localhost:11434/v1`. Auto-Probe detects local model tags from `/api/tags`.

---

## 6. Anthropic 入站与 `anthropic_native` 标记

入站协议与上游线协议是两个独立概念：

- `anthropic_messages`：该渠道**接受** `/v1/messages` 入站流量。网关会按渠道自身的
  Provider Type 把请求翻译成 OpenAI/Gemini 线协议，再把响应翻译回 Anthropic 格式。
  普通文本与工具调用都可以这样跨协议转译。
- `anthropic_native`：显式声明该渠道的**上游**本身就说 Anthropic Messages 线协议
  （典型场景：OpenAI 兼容聚合网关背后的 Claude 端点）。只有渠道类型为 `anthropic`
  或显式带有 `anthropic_native` 标记时，网关才会把 Anthropic JSON 原样发往上游
  `<base>/v1/messages`。

同时声明 OpenAI 对话/Responses 与 `anthropic_native` 的聚合渠道，会按请求保留对应线协议：OpenAI 调用走 OpenAI 端点，Anthropic 入站走 Messages。原生标记不再强制改写所有对话；否则 `reasoning_effort` 等模型参数会在不兼容的转译中丢失。

跨协议转译遵循以下规则。

- 原生 Messages 请求保留 `metadata`、`cache_control` 和签名内容。转译时省略元数据和缓存提示，保留提示词、工具定义及文本结果。失败的工具结果带有 `[tool_error]` 前缀。
- `thinking.type` 的 `enabled` 和 `adaptive` 映射为开启推理，`disabled` 映射为关闭。`thinking.display` 支持 `summarized`、`omitted`、`updates`、`titles`、`highlights`、`null` 和省略；它只影响响应展示，转译渠道一律接受。`output_config.format` 转为上游 `response_format`，`output_config.task_budget` 无 Chat 对应项时省略，其余 `output_config` 选项仍需原生渠道。映射后的模型能力未知时，转译请求按渠道协议的通用推理参数发送，不直接拒绝；已确认不支持的模型仍拒绝。转译渠道保留对话正文和工具调用，不输出原始推理内容或伪造签名。要求 `summarized` 时，转译渠道通过响应头告知摘要不可用。需要签名摘要时请选择原生渠道。
- 单独指定 `output_config.effort` 时开启推理。与 `disabled` 同时指定会返回 400。网关按映射后的上游模型校验能力并执行路由限制。显式强度优先使用同名档位。标准档位缺失时，从 low、medium、high、xhigh、max、ultra 中选择最接近且低于请求的可用档位。自定义档位仅精确匹配。请求档位和实际档位都必须符合路由策略，无法满足时继续尝试其他合规渠道。
- 手动预算 `thinking.budget_tokens` 只能近似转换。按 512、1024、8192、24576、32768 的上限依次映射到 minimal、low、medium、high、xhigh，超出则映射到 max。缺少对应档位时优先向下匹配，低于最低档时取最低档。响应的 `X-Airoute-Warning` 会提示预算已转换。需要精确预算时请配置原生渠道。
- 工具结果中的 `tool_reference`、纯文本搜索结果和纯文本文档会按原顺序编码成工具消息中的 JSON 文本，保留调用 ID。工具引用不会自动注册或授权新工具。URL 和 Base64 图片会按编号放到所有并行工具结果之后的用户消息中，上游必须支持图片输入。
- `top_k`、签名或脱敏推理块、服务端工具、独立文档、二进制文档、要求原生引用标注的工具结果和无法识别的内容块仍需原生渠道。已有匹配模型但渠道无法处理这些功能时，网关返回 HTTP 400 和原因。未找到模型时仍返回 HTTP 404。

使用 `X-Airoute-Warning` 查看最终响应对应的降级项。普通请求和流式请求使用相同规则，失败渠道的提示不会传递到后续渠道。日志中的 `messages protocol adaptation` 记录每次实际尝试的渠道、上游协议、展示偏好、请求强度、实际强度和转换项。筛选阶段拒绝请求时，可按 trace ID 关联 `messages translation rejected` 与访问日志。参数诊断仅记录预定义值，其他值归为 `other`，不写入提示词、工具内容、元数据或思考文本。

OpenAI 兼容上游返回 HTTP 400 并明确指出请求的输出上限过大时，网关核对请求值，按上游给出的较小正整数上限重试一次。重试只调整这次调用的输出上限，保留原始消息和工具。输入本身已超过模型上下文时，降低输出额度无效。应扩大上游上下文或在客户端精简工具和会话历史。例如，可在新的 Claude Code 会话中使用 `claude --tools "Read,Grep,Glob,Edit,Write,Bash"`。

在已安装 Claude Code 的开发机上，可运行 `AIROUTE_TEST_CLAUDE_CODE=1 go test -count=1 ./tests -run TestClaudeCodeClientGPUStack`。测试使用临时目录、本机网关和模拟上游，覆盖客户端工具、ToolSearch 回传、推理配置、输出上限重试和流式结束。真实模型的上下文容量和可用性需要另外验证。

渠道配置建议如下。

1. 官方 Anthropic：Provider Type 选 `anthropic`，无需额外标记。
2. OpenAI 兼容聚合网关但原生支持 Claude：在渠道 `protocols` 中加入
   `anthropic_native`（同时保留 `anthropic_messages` 作为入站能力）。
3. 仅支持 OpenAI 协议的上游：不要添加 `anthropic_native`，让网关转译。

可通过管理 API 增补标记（示例，渠道 4）：

```bash
curl -X PUT http://127.0.0.1:8080/api/v1/admin/channels/4 \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"...","type":"openai","base_url":"https://.../v1","api_key":"...",
       "models":["..."],"protocols":["openai_chat","openai_response","anthropic_messages","anthropic_native"],
       "priority":1,"weight":10,"timeout_seconds":300,"status":"active"}'
```

> 控制台的「上游线协议标记（Upstream Wire Markers）」区域已独立提供 `anthropic_native`
> 开关，与入站端点协议分离展示；编辑渠道时亦可直接勾选或通过 API 保留。
