# 管理审计与渠道配置治理

## 在系统日志页操作

管理员展开“管理审计与配置版本”，按操作者、路由或数字编号检索。版本和操作各自按编号倒序分页，默认每页各 25 条。版本行的审计编号对应下方管理操作编号。展开“节点生效”查看每个目标节点的状态和时间，点击“刷新记录”获取新回执。

1. 展开“渠道超时灰度发布”，选择启用的渠道、一个在线节点和新的超时秒数。至少需要两个在线节点。确认后仅目标节点使用候选超时，其余节点仍使用数据库中的原值。
2. 刷新记录，确认试用节点已生效，并观察业务指标。可取消灰度，或在该节点最近 30 秒内成功回执后确认全量发布。发布会生成正式版本。普通渠道更新会使同渠道试用失效。
3. 检查正式版本的节点回执。每个运行后台任务的实例每 5 秒登记心跳，在读取待处理任务后重新加载配置。加载失败会记录失败并重试。目标集合为版本写入时最近 30 秒内登记的节点。离线节点可能保持等待，后加入节点不追补历史回执。回执表示配置加载结果，不代表上游健康检查通过。
4. 如需撤销，核对最新版本的前后值并确认回滚。服务器只使用历史记录恢复优先级、权重、超时、并发上限、队列长度与等待时间。其他字段同时变动、版本过期、渠道删除或参数不合法时拒绝回滚。撤销本身会生成新版本。旧版记录缺失的容量字段会保留当前值。
5. 输入保留天数（1–3650，默认 90）并确认归档。此操作对全部超过期限的版本与操作生效，与当前筛选无关。勾选“查看归档”可检索已归档记录。归档是一次性逻辑归档，数据仍留在原表，不会自动清除或释放磁盘空间。

## 接口与部署

所有接口在管理员组下，前缀为 `/api/v1/admin/system/changes`。

| 方法及相对路径 | 参数示例 |
| --- | --- |
| GET 根路径 | `?q=alice&page=1&size=25&archived=false`，每页最多 100 条 |
| POST /rollouts | `{"channel_id":2,"base":8,"candidate":90,"node":"gw-a"}`，base 取 channels 列表中的当前版本 |
| POST /rollouts/9/promote 或 /rollouts/9/cancel | `{"confirm_id":9}` |
| POST /8/rollback | `{"confirm_version":8}` |
| POST /archive | `{"retain_days":90,"confirm":true}` |

409 表示需刷新并核对版本及回执。202 表示写入已提交但热加载或广播未完成，请检查节点状态，避免重复执行。

迁移 65 依赖迁移 59 及渠道容量、模型能力列。旧表缺少必要列时延后迁移。每节点使用唯一的 NODE_ID、同步时钟和同一数据库，启动 AdminHandler.RunRollout(ctx)。迁移创建 rollout_nodes、channel_rollouts、rollout_receipts 并扩展 admin_operations 和 channel_versions。灰度必须在所有节点升级并启动后台任务后使用。

管理员写入在请求前登记操作者、路由模板、方法及可识别的数字目标，结束后更新 HTTP 状态。状态 0 表示尚未完成或未能写回。渠道编辑、批量状态、发布和回滚在业务事务内关联审计编号。直接 SQL 和历史版本可能没有关联。渠道新增和删除不生成更新版本。请求体、原始路径、查询串、密钥和自由文本配置均不写入版本快照。

## 回归验证

使用 `/usr/local/go/bin/go test ./internal/storage ./internal/controlplane -run 'Test(Flow65|ChannelChangeHistory|ChangeAudit)'`。PostgreSQL 用例 TestPostgresFlow65 仅在 integration 标签下运行，要求 AIROUTE_FLOW65_EMPTY_POSTGRES 指向独立空测试数据库。前端在 web 目录运行 `node_modules/.bin/vitest run src/components/SystemLogConsole.test.jsx src/components/logs/ChangeHistory.test.jsx`。
