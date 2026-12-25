# 用户工单与视频任务

## 控制台操作

1. 打开「公告与消息 → 我的消息 → 我的工单」，点「提交工单」。填写标题和问题描述，可选填本人请求的完整 Trace ID。也可在审计日志详情中提交，系统会带入该条 Trace ID。不要提交密钥、密码或临时签名链接。
2. 在「调试台 → 视频生成」选择提交时使用的密钥。任务中心通过 `GET /v1/videos?limit=50` 分页展示当前密钥的视频，「加载更多」以 `after` 游标读取下一页，只显示当前允许访问的模型。选择任务后轮询 `GET /v1/videos/:id`，完成后通过 `GET /v1/videos/:id/content` 下载成片。下载失败时点击「重新查询」，只读取原任务，不会再创建视频。供应商是否仍保留成片取决于其保留策略。「删除任务」调用 `DELETE /v1/videos/:id`，同时删除供应商成片与网关记录。
3. 点击「视频申诉」会带入网关任务 ID。提交后在「我的工单」查看处理进度和回复。任务受理即收费，查询免费，失败或取消不自动退款，提交申诉不修改账单。
4. 管理员在「我的消息 → 处理工单」打开记录，填写回复并选择处理中、已解决或已关闭。工单所有者收到个人消息，可刷新工单查看对话。用户再次回复会将状态改回待处理。

## 控制面接口

使用已登录的控制台会话。写入使用 JSON 并遵循控制台 CSRF 规则。用户前缀为 `/api/v1/user/support/tickets`，管理员前缀为 `/api/v1/admin/support/tickets`。

| 方法和相对路径 | 行为 |
| --- | --- |
| GET 根路径 | 按最近更新时间倒序，`offset` 从 0 开始，每页 20 条。用户只见自己的记录，管理员队列可见全部 |
| POST 用户根路径 | 创建工单，必填 `subject` 和 `body`，可带 `trace_id` 和 `video_id`。标题最多 120 字，正文最多 4000 字 |
| GET /:id | 返回工单及按时间排序的 `replies` |
| POST /:id | 用户提交 `body` 后变为 `open`。管理员另需提供 `status`，取值为 `processing`、`resolved`、`closed` |

创建和回复返回 `data.id`。关联 Trace ID 时使用本人密钥与审计记录精确匹配，视频归属按账号验证。无权访问和记录缺失统一返回 HTTP 404。工单时间为 Unix 毫秒。

## 视频后台

迁移 62 创建 `support_tickets`、`support_replies`、`video_task_updates`，并在旧表具备所需列时补入已有账号视频任务。视频归属以 `video_tasks.owner` 为准，工单归属以 `support_tickets.user_id` 为准，回复保留原作者。公共入口为 `AdminHandler.RegisterSupportRoutes` 与 `AdminHandler.RunVideoUpdates`。

新账号任务的路由固定信息与待查询记录在同一事务内写入，初始状态为 `queued`。后台每 5 秒领取最多 12 条任务，首次查询延迟 15 秒，租约随尝试次数从 30 秒退避到 120 秒、900 秒。查询固定到创建渠道的 `GET /v1/videos/{upstream_id}`，每次限时 15 秒。前台暂停或关闭页面不影响后台。临时请求错误等待下次重试。后台 HTTP 410 记为已过期。

前台与后台共用条件更新。状态采用 OpenAI 官方取值 `queued`、`in_progress`、`completed`、`failed`，另有网关终态 `cancelled`、`expired`；迁移 72 将存量 `pending` 改为 `queued`，并新增 `progress`、`seconds`、`size`、`prompt` 列。完成、失败、取消、过期进入终态，状态和个人消息同事务写入，重复查询不会重复通知。已过期任务再次查询成功可转为已完成。历史仅保存状态和进度，不保存供应商签名链接和原始错误。已删除任务对应的后台记录每小时清理。无账号归属的密钥没有个人消息。

## 定向验证

```sh
/usr/local/go/bin/go test ./internal/storage ./internal/controlplane ./internal/api -run 'Video|Support|Flow62'
cd web
./node_modules/.bin/vitest run SupportTickets VideoTasks NotificationCenter LogDetailModal functional-details
./node_modules/.bin/eslint src/components/{SupportTickets*,NotificationCenterView,LogDetailModal,VideoTasks*}.jsx --max-warnings=0
```

默认使用 SQLite。仅在独立的空 PostgreSQL 测试库中设置 `AIROUTE_FLOW62_ISOLATED_DSN` 后运行 `TestFlow62`，测试会执行迁移并创建测试账号。
