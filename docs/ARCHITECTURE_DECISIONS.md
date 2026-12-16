# Airoute 架构决策记录 (Architecture Decision Records)

本文档记录 Airoute 架构审查与整改过程中确立的核心取舍、未在本轮一次完成的大规模拆包演进路线，以及需要真实服务验证的前提条件。

---

## ADR-1：计费预扣保持数据库为强一致权威来源

- **状态**：已采纳并落地（租约机制已合入）
- **背景**：每次非 `GET` 计费请求均同步执行一次数据库预扣事务（锁定 `api_keys` 与 `users` 行），在数据库抖动时会返回 `503 billing_unavailable`。
- **决策**：继续以 PostgreSQL / SQLite 作为预扣与结算的唯一权威来源，不将可用余额授权下放到进程内存或 Redis TTL。通过以下配套机制控制风险：
  1. 非 `pending` 预扣绑定实例标识 `owner`，由 `gateway_instances` 心跳与 90 秒失联回收器防止 SIGKILL/OOM 永久泄漏额度；
  2. `pending = TRUE` 预扣永不由租约回收器自动删除，确保已交付请求不会变为可重复消费余额；
  3. 并发在途上限从余额不足中拆分，单独返回 `429 too_many_inflight_requests`。
- **后续演进**：若单热点账号的行锁争用成为压测瓶颈，再评估在 `users` / `api_keys` 上维护原子 `reserved_units` 汇总列以消除 `SUM(amount_units)` 聚合。

---

## ADR-2：账务域从 `internal/storage` 拆至 `internal/ledger`

- **状态**：已规划，**本轮暂未执行**
- **未执行原因**：当前 `internal/storage` 下包含预扣、结算、批处理、对账、保留策略、钱包与支付等状态机，大量事务路径依赖 PostgreSQL `FOR UPDATE` 与 SQLite 差异行为。本机缺少 Docker / 真实 PostgreSQL 服务，无法在迁移时执行 `-tags=integration` 全链路验证，直接搬迁风险高于收益。
- **分阶段计划**：
  1. **阶段 A**：在具备 CI PostgreSQL 集成环境的分支中，先定义 `internal/ledger` 领域错误与仓储接口（仅暴露预扣、调整、转 `pending`、释放、结算、对账原语）；
  2. **阶段 B**：迁入 `billing_reservation*.go`、`settlement*.go`、`billing_reconcile*.go`、`billing_ledger_retention.go`，保留 `storage` 仅承载 SQL 方言、事务执行与迁移；
  3. **阶段 C**：同步迁移支付与钱包状态机，并在真实 PostgreSQL + Redis 上跑完并发结算、断连排空与租约回收集成测试。

---

## ADR-3：`internal/api` 按子域进一步子包化

- **状态**：部分落地（出站客户端已迁至 `internal/mcpclient`）
- **本轮已完成**：
  - 将无反向依赖的出站 MCP 客户端（streamable HTTP、legacy HTTP/SSE、stdio、同源重定向校验与环境变量白名单）抽离至 `internal/mcpclient`，并将 `callLegacySSEMCPTool` 与 `executeStdioMCPTool` 拆分至 60 行以内；
  - 将 `SetupRouter` 拆分为 `router_control_plane_routes.go` 中多个 ≤60 行的注册函数，并固化 `TestSetupRouterRouteTable`（245 条路由）。
- **本轮暂未执行**：
  - 将 MCP 服务端迁至 `internal/mcp`：目前 `mcp_chat.go` 直接依赖 `internal/api` 的 `RecordUsage`、`boundPrepaidCompletion`、`resolveChatUsage`、`estimateQuotaCost` 等内部计费/用量辅助函数，需要先抽出稳定的用量记录与对话调用接口后再迁移；
  - 将 Gemini 原生接口迁至 `internal/api/gemini`：需要同步解耦共享流式结算与协议错误映射。
- **分阶段计划**：先提炼 `UsageRecorder` / `ChatInvoker` 接口到中间层包，再迁移 MCP 服务端与 Gemini 子包，并保持 `TestSetupRouterRouteTable` 持续守护路由契约。

---

## ADR-4：四个流式处理器用量结算统一抽象

- **状态**：已核实语义分叉，**本轮跳过代码合并**
- **核实到的 3 处实质语义差异**：
  1. **`499`（客户端断连）时的估算行为不一致**：
     - `internal/api/chat_stream_handler.go:93-100`：仅在 `totalPromptTokens == 0` 时估算 prompt tokens 并标记 `usageSource = "estimated"`，**不估算**已累计输出的 completion tokens，也**不调用** `observePromptEstimate`；
     - `internal/api/inbound_anthropic_stream_tools.go:112-128`、`internal/api/gemini_inbound_stream_tools.go:15-27`、`internal/api/responses_stream.go:91-104`：在 `200` 与 `499` 两种状态下均同时估算 prompt 与 completion tokens，并在已有上游 prompt tokens 时调用 `observePromptEstimate`。
  2. **`UsageSource` 标记不一致**：
     - `internal/api/responses_stream.go:91-122`：发生回退估算后未设置 `AuditRecordParams.UsageSource`（留空），其余三处均标记为 `"estimated"`。
  3. **空估算守卫不一致**：
     - Anthropic（`inbound_anthropic_stream_tools.go:116-120`）：仅在 `streamFallbackPromptTokens(canonicalReq) > 0` 时将 `usageSource` 标为 `"estimated"`；
     - Gemini（`gemini_inbound_stream_tools.go:17-19`）：只要 `*promptTokens == 0` 即无条件标记 `usageSource = "estimated"`。
- **后续统一契约方案**：先由业务方确认 `499` 断连场景下是否统一计入已生成 completion tokens（建议统一计入，并统一在 `estimated > 0` 时标记 `UsageSource = "estimated"`），同步补充四协议契约回归测试后，再抽离 `internal/api/stream_usage_resolution.go` 与共享流会话状态机。
