# Airoute 部署与故障转移

Airoute 在进程内缓存渠道、模型路由和密钥配置。控制面和审计仍使用数据库；本地审计队列满时请求最多等待 500ms，随后落盘至 `GATEWAY_USAGE_SPILL_DIR`（默认 `data/`）并由后台循环重放，不会无限阻塞请求。严格计费场景推荐开启 Redis Streams 集中式队列。

## 单机 SQLite

Helm 默认运行一个副本，使用 ReadWriteOnce PVC 保存 SQLite 数据，并使用 `Recreate` 更新策略避免新旧 Pod 同时打开数据库。SQLite WAL 不支持跨机器共享网络文件系统；不要把同一个 SQLite 文件挂给多个网关副本。Ingress 默认关闭。Chart 创建包含随机 `admin-password` 与 `admin-secret` 的 Secret；升级时保留此 Secret，避免登录凭证失效。

```bash
helm install airoute ./helm/airoute -n gateway --create-namespace
kubectl get secret airoute-auth -n gateway -o jsonpath='{.data.admin-password}' | base64 -d
```

## 多副本 PostgreSQL

多副本需要集中式 PostgreSQL、所有副本共享的管理员签名密钥、禁用 SQLite PVC，并为需跨副本访问的文件配置共享对象存储。Chart 会拒绝开启多副本但仍挂载 SQLite PVC 或未提供 PostgreSQL Secret 的配置。

```bash
# 事先创建含键 url 的 PostgreSQL Secret，以及可选的管理员认证 Secret。
helm upgrade --install airoute ./helm/airoute -n gateway --create-namespace \
  --set replicaCount=3 \
  --set persistence.enabled=false \
  --set database.existingSecret=airoute-database
```

各副本每 10 秒从数据库同步配置。熔断状态仍由各进程独立维护，切换取决于具体请求的上游耗时；没有固定的故障转移毫秒数或可用率保证。流式请求在首个内容块或工具调用前可以尝试备用渠道。首包阶段最多缓冲 64 个前导帧；缓冲已满后再收到合法事件即提交连接，并按顺序转发全部已缓冲帧与当前帧，后续不再回退。已提交连接后的错误会返回给客户端。父请求取消会立即退出首包等待、释放对应代际的 canary，并保留取消原因和渠道轨迹。

## 计费预扣依赖数据库

所有需要计费的非 `GET` 请求（含 WebSocket 会话升级）均须在进入上游前同步完成一次数据库预扣事务（锁定 `api_keys` 与 `users` 行并核验钱包可用余额、Key 预算与单账号并发上限）。数据库不可用时采用 fail-closed 策略，直接返回可重试的 `503 billing_unavailable`（`Retry-After: 2`）。这是为保证多副本资金强一致与防止并发透支的有意设计；并发在途请求达上限时单独返回 `429 too_many_inflight_requests`（`Retry-After: 1`），与余额不足（`402 insufficient_quota`）区分。

## 预扣租约

每条非 `pending` 的预扣记录均写入所属进程的稳定实例标识 `owner`（写入 `billing_reservations.owner`）。网关运行期间：

- 实例启动后立即并在每 15 秒刷新 `gateway_instances` 心跳时间戳；
- 每 60 秒执行一次清理：仅回收 `pending = FALSE` 且所属实例已失联超过 90 秒（或不存在）的预扣记录，以及 `owner = ''` 且创建时间超过 1 小时的遗留非 `pending` 记录；
- 优雅停机在 HTTP 排空完成且后台任务退出后主动从 `gateway_instances` 注销当前实例；
- 请求结束取消预扣失败时，按 `1/2/4/8/16s` 退避重试，全部失败后记录错误日志并交由实例重启/失联后的租约回收器释放；
- **`pending = TRUE` 的预扣记录（已交付响应或已提交异步任务）永远不会被租约回收器自动删除**，仅由结算事务或孤儿任务回收逻辑处理。

## 集群状态一致性清单

| 状态 | 权威来源 / 作用域 | 故障与降级行为 |
| :--- | :--- | :--- |
| 配置快照（渠道、路由、密钥、定价） | 数据库（每 10 秒轮询同步）+ Redis Pub/Sub 秒级广播 | Redis 不可用时退化为最多 10 秒轮询同步 |
| RPM 与 TPM 限流 | Redis 集群滑窗（RPM 有序集合，TPM 1 秒粒度哈希） | 300ms 超时或 Redis 故障时退回单节点同语义 60 秒滑窗 |
| 熔断器状态与探针名额 | 单节点内存 | 各副本独立维护；切换取决于当前节点观测到的上游错误 |
| 会话亲和 | `sessionPins` 单节点 8192 容量 LRU + Redis 共享（100ms 超时） | Redis 不可用时退回单节点 LRU 与 Rendezvous 哈希 |
| MCP SSE 会话 | 单节点内存 | 跨副本不共享；多副本部署需要负载均衡会话粘性 |
| 控制台系统日志环形缓冲 | 单节点内存 | 仅展示响应实例日志；跨副本排障需查询共享审计库的 `trace_id` |
| 计费预扣与结算账本 | PostgreSQL / SQLite（强一致权威源） | 不可用时返回 `503 billing_unavailable`（fail-closed） |
| 审计 spill 文件 | 节点本地磁盘（`GATEWAY_USAGE_SPILL_DIR`） | K8s 未挂载 PVC 时 Pod 重建会丢失未重放记录；生产应挂载持久卷或启用 Redis Streams |

## MCP 会话与控制台日志的副本边界

MCP SSE 会话保存在单副本内存中，跨副本不共享：负载均衡把后续请求打到另一副本时，会话会中断。多副本场景需要粘性路由或共享会话存储，当前版本未内置。控制台「系统日志」同样只展示响应实例的进程内环形缓冲，不聚合其他副本；跨副本排障需结合共享审计库里的 `trace_id` 检索。

## 健康检查与就绪探针

- `GET /health`（以及 `/healthz`、`/v1/health`）是**存活**探针：只要 HTTP 进程能应答就返回 200，不访问数据库/Redis，用于边缘代理和人工快速判断。
- `GET /health/ready`（以及 `/healthz/ready`、`/readyz`）是**就绪**探针：数据面已加载配置快照、且已注册的依赖探针（PostgreSQL/SQLite `PingContext`、配置了 Redis 时的 `PING`）全部通过才返回 200，否则 503，并给出脱敏的逐项状态（`ok` / `unavailable`）。单次评估有 2s 上限，原始错误不会返回给未认证调用方。

Compose/Dockerfile、Swarm stack、Helm chart 与 `deploy/kubernetes.yaml` 的**就绪/健康检查**都使用 `/health/ready`；Kubernetes 的 `livenessProbe` 仍使用 `/health`，避免数据库短暂抖动导致容器被重启。`scripts/docker-rebuild.sh` 轮转副本时轮询的容器健康状态因此也是就绪状态。

## 连接与停机

HTTP Transport 按需建立连接，最多保留 2048 个空闲连接、每 Host 最多 512 个空闲连接；这些数字不是预热连接数或并发上限。

收到 `SIGTERM`/`SIGINT` 后进程停止接收新连接，最多等待 `GATEWAY_SHUTDOWN_TIMEOUT_SEC`（默认由 `GATEWAY_DRAIN_TIMEOUT_SEC + 15s` 派生为 135s）让在途请求完成——其中包括客户端断连后继续排空上游的 `GATEWAY_DRAIN_TIMEOUT_SEC`（默认 120s）预算——随后停止审计队列（落盘/刷库）并关闭数据库。信号处理在初始化之前注册，因此迁移/启动阶段的信号也会走同一套清理流程，而不是直接杀死进程。

编排层必须给出更大的宽限窗口：Compose/Swarm 服务使用 `stop_grace_period: 150s`（Docker/Swarm 默认 10s 会在排空完成前 SIGKILL），Helm 使用 `terminationGracePeriodSeconds: 180`（可配置）。若数据库持续不可用直到进程退出，内存中未写入的审计记录仍有丢失风险；对严格计费场景应配置 Redis Streams、监控持久化错误，并确保数据库在停机前恢复。

审计停机后新到达的记录会在字段归一化后直接写入本地 spill 文件，不再进入 Redis。
Redis Stream 使用已确认游标与消费组最早 Pending ID 中较早的水位线执行 MINID
修剪；即使持续有在途消息，也可清理安全水位线之前的历史。孤儿消息回收失败会记录
包含 consumer 与错误的结构化警告。终止分发错误保留 attempted / skipped 渠道，
包括准入拒绝、确定性载荷错误和跨模型回退；审计失败说明同时记录跳过的渠道。


## 本地两副本故障演练

先准备 web/dist 和 Go 依赖，确认 Docker 已有 postgres:16-alpine、redis:7-alpine、nginx:alpine。执行 `python3 scripts/e2e_isolated.py`。脚本编译当前网关及 E2E 套件，在临时内部网络创建两个网关、独立数据库、Redis、Nginx 和模拟供应商。不会读取已有服务的订单或调用外部收费模型。

每轮检查主渠道 503 后由备用渠道返回指定响应，核对用量、Trace ID、对应密钥消费及撤销结果。随后停掉首个网关副本，再经原入口执行一次建钥到撤销。默认代理将连接超时限制为 2 秒，多个 worker 共享节点故障状态。保留长连接读取超时，不允许已发送的非幂等请求因故障被强制重放。一次演练耗时不能作为生产服务等级承诺。

`AIROUTE_E2E_ISOLATED=1` 只用于一次性环境，会临时停用内置 MCP 服务并写入测试技能。连接已有环境时请保留默认值。已启用鉴权的 MCP 测试可设置 `AIROUTE_E2E_MCP_KEY`。如部署策略确实缓存 Skills 包，可另设 `AIROUTE_EXPECT_EDGE_CACHE=1` 验证第二次下载命中。默认策略在源站核验 ETag。

演练还验证密钥确认前不可用、过渡期双凭据共享身份、提前失效、单节点渠道超时灰度与全量发布的两节点回执。数据库备份、恢复演练及定时服务模板见[恢复验账](RECOVERY_DRILL.md)。

### 控制台浏览器验收

在能直连 Docker 网桥的 Linux 主机上，先按上述要求准备 Go 依赖和三个本地镜像。使用 Node.js 22，在仓库根目录执行以下命令。

```sh
make build-web
npm ci --prefix tests/browser
tests/browser/node_modules/.bin/playwright install chromium
python3 scripts/e2e_isolated.py --browser
```

已有兼容的 Chromium 时，可设置 `CHROMIUM_PATH` 指向可执行文件，跳过浏览器下载。测试在独立集群内开启注册、发放测试余额并模拟上游。它会检查服务商增删改与探测、模型路由保存、密钥停用、实时日志、移动端布局、普通用户权限，以及流式思考和向量结果。51 次非流式调用用于核对余额、密钥支出、分页和跨页 CSV 导出。浏览器模式单独运行，单节点故障演练仍用不带参数的命令。
