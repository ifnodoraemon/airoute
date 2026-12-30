# Dashboard 运营告警与客户经营

管理员在 Dashboard 的运维告警与诊断展开「客户经营、渠道质量与告警投递」。面板按需加载，点击「刷新」可获取最新趋势、提醒和投递结果。经营指标为全局口径，不受 Dashboard 单个密钥筛选影响。

## 配置与验收

迁移 64 负责创建 `ops_delivery_settings`、`ops_deliveries`、`ops_customer_reminders`，并兼容旧告警表缺失的实例与采样列。沿用 `AdminHandler.RunAlerts(ctx)`，各节点使用同一数据库并保持时钟同步。配置由部署人员在所有网关实例设置，重启后生效。

| 变量 | 含义 |
| --- | --- |
| `AIROUTE_OPS_WEBHOOK` | 受信任的 HTTPS POST 接收地址，缺省时不投递 |
| `AIROUTE_OPS_ESCALATION_WEBHOOK` | 可选的独立升级地址，未配置有效地址时使用主地址 |
| `AIROUTE_OPS_WEBHOOK_TOKEN` | 可选 Bearer 凭据，两个接收地址共用，仅应配置在相同信任域 |
| `AIROUTE_ALERT_LOW_BALANCE` | 可选账户余额阈值，参见[站内告警](operations-alerts.md) |

1. 外部投递默认关闭。设置受控测试接收端后，在「外部投递」勾选 HTTPS 投递，填写未确认升级时限并保存。范围为 1 至 10080 分钟，默认 30 分钟。界面不显示地址和凭据。
2. 「发送外部测试」只创建测试任务。刷新后查看返回码、尝试次数和状态。原告警中心的「发送测试通知」仅供站内测试。测试任务不升级。
3. 未成功的任务按 10、20、40、80 秒退避，实际执行时间取决于轮询和积压。5 次均失败后显示「重试」。按下后重新排队，沿用原幂等键。列表显示最近 50 条，失败优先。
4. 关闭开关停止领取任务，已发出的请求可能完成。再次启用后可继续处理尚未失效的队列。不要将生产接收地址用于测试。

## 接收协议

网关约每 10 秒扫描。HTTPS 请求超时 4 秒，不跟随重定向，仅 2xx 表示接收成功。失败只记录 HTTP 状态或固定错误类别。正文不含用户名、密钥、请求内容或凭据。

```json
{"alert_id":42,"phase":"open","kind":"channel","subject":7,"instance_id":"node-abc","started":1760000000000,"resolved":0}
```

- `kind` 包括 channel、budget、balance、payments 和 test。`subject` 是来源对象的内部数字编号。时间为 Unix 毫秒。
- `open` 表示启用后检测到未解除事件。`escalate` 只对超过时限、未确认、未恢复的事件投递，超过 30 秒未采样的渠道不升级。`recovery` 将恢复时间发到主地址，包括已确认事件。轮询之间已结束的短事件可能只收到恢复。
- 每个事件阶段由数据库主键去重。工作实例按条件更新抢占 30 秒租约，旧实例不能覆盖已被重新领取的结果。接收方应按 `Idempotency-Key`（例如 `ops-42-open`）幂等处理。不同数据库共用接收端时按来源隔离键空间。接收成功后网关崩溃仍可能导致重复请求。
- 已恢复的事件取消未完成的触发和升级，已确认的事件取消待升级任务。确认不影响采样或恢复记录。

## 客户与渠道

- 客户趋势按使用日志的 tenant_id 与启用的普通用户名称匹配。对比最近 7×24 小时与此前等长窗口的请求数。近期有记录即活跃，零记录为沉默，包含尚未使用的新账号。日志保留不足或自定义租户名会影响统计。
- 管理员填写 UTC 续费日期，保存后进入提醒计划。到期前 7 天起发送个人站内信，期间新增的计划下一轮发送。清空并保存可取消未发提醒。相同用户和日期只发一次，改日期可建立新计划。此操作不扣费、不变更订阅。
- 启用的有预算密钥消耗达到 90% 后，向其启用的普通用户所有者发送站内信，每次告警只发一次。优先使用 user_id，旧密钥仅在没有用户编号时按租户名称匹配。提醒与外部开关独立，用户通过现有消息中心查看和标记已读。
- 渠道 SLA 为近 7 天终端请求成功率。状态码小于 200、达到 400 或存在错误信息均记失败。历史切换链归入最终渠道。质量评分为 SLA 百分值乘以 `0.8 + 0.2 × max(0, 1 - 平均延迟毫秒 / 5000)`，无请求显示空值。
- 故障时长按渠道编号裁剪到近 7 天，合并重叠的多实例断路器异常区间。未恢复且过期的区间仅计到最后采样。该值表示观测到异常的时间，不能直接推导全平台不可用率。

## 管理接口与回归

路径前缀为 `/api/v1/admin/ops`，要求管理员会话。

| 方法 | 相对路径 | 用途 |
| --- | --- | --- |
| GET | 根路径 | 返回 settings、configured、escalation_target、deliveries、customers、channels |
| PUT | /settings | 保存 enabled 布尔值和 minutes 整数 |
| PUT | /customers/:id/renewal | 保存 date 字符串 YYYY-MM-DD，空字符串取消 |
| POST | /test | 创建外部测试任务，202 表示入队 |
| POST | /deliveries/:id/:phase/retry | 重试指定告警阶段，202 表示入队 |

使用内存 SQLite 和本地临时 TLS 接收端运行以下测试。PostgreSQL 分支仅在指定专用测试库 AIROUTE_TEST_DATABASE_URL 时运行，测试数据放在临时模式。

```sh
/usr/local/go/bin/go test -race ./internal/storage ./internal/controlplane -run '^Test(OpsFlow64|OpsLegacySchema|OpsAlerts|OpsLocalWebhook|OpsWebhookPhases|AlertRoutesRequireAdmin)$' -count=1
cd web && node_modules/.bin/vitest run src/components/Dashboard*.test.jsx
```
