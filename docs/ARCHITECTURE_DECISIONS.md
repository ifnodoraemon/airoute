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

- **状态**：MCP 服务端与出站客户端已完整抽离（`internal/mcp`、`internal/mcpclient`）
- **已完成**：
  - 将无反向依赖的出站 MCP 客户端（streamable HTTP、legacy HTTP/SSE、stdio、同源重定向校验与环境变量白名单）抽离至 `internal/mcpclient`；
  - 将 MCP 服务端（`mcp_*.go` 与 `math_eval.go`）抽离至 `internal/mcp`，通过 `internal/api/mcp_wiring.go` 注入窄回调接口 `mcp.ChatDeps`（彻底解除对 `internal/api` 内部计费与会话函数的直接耦合），并保留 `MCPHandler = mcp.Handler` 与 `NewMCPHandler` 桥接；
  - 将 8 个超长 MCP 函数全部拆分至 ≤60 行并从基线债务中移除，服务端与客户端握手版本统一源自 `internal/buildinfo.Version`；
  - 将 `SetupRouter` 拆分为 `router_control_plane_routes.go` 中多个 ≤60 行的注册函数，并固化 `TestSetupRouterRouteTable`（245 条路由）。
- **后续演进**：将 Gemini 原生接口迁至 `internal/api/gemini`，并持续由 `TestSetupRouterRouteTable` 守护路由契约。

---

## ADR-4：流式处理器生命周期与用量结算统一抽象

- **状态**：已采纳并落地（`internal/api/stream_lifecycle.go`）
- **核心统一契约**：
  1. `internal/api/stream_lifecycle.go`（`streamSession`）统一承载 5 条流式路径（OpenAI Chat、Responses、Anthropic Messages、Gemini、原生流透传 `native_stream.go`）的 TTFT 记录、多 choice 字符累计、`499` 客户端断连排空、输入输出缺失回退估算、`UsageSource = "estimated"` 标记、Tokenizer 校准（`observePromptEstimate`）、延迟结算（`RecordUsageDeferred`）与成功链路追踪采样（`RecordSuccessTrace`）。
  2. `200` 与 `499` 断连均统一按实收或累计生成字符估算 prompt/completion tokens，不再遗漏多 choice 输出、`observePromptEstimate` 或 `UsageSource` 标记；各协议文件仅保留各自的 SSE 帧格式适配，并将 4 个大型流式入口函数均拆分至 ≤60 行（从基线债务中移除）。
