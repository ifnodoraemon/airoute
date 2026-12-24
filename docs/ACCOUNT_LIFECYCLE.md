# 本地账号找回、个人数据与注销

## 使用流程

1. 在登录页或登录弹窗选择「忘记密码？」。填写已验证邮箱，收到邮件后粘贴验证码，输入两次新密码（12 至 72 字节）。重置成功后重新登录，所有旧登录令牌和会话 Cookie 均失效。重置不轮换 API 密钥。
2. 历史邮箱默认未验证。仍能登录的本地用户可在「个人账号中心 → 数据与注销 → 验证找回邮箱」输入当前密码及邮件验证码完成补验。缺少邮箱、邮箱重复或已失去邮箱访问权时，请联系管理员核实身份。注册时真正通过邮箱校验的本地账号可直接找回，开发模式返回的注册验证码不建立找回资格。
3. OAuth 用户通过原身份提供方找回，管理员通过运维流程处理。所有活跃的普通用户（含已验证本地、未验证本地及 OAuth 账号）在零余额且无在途业务时均支持自助注销。锁定和已注销账号不能借助找回流程重新启用。
4. 在「数据与注销」选择「导出个人数据」流式下载 `airoute-account.json`。内容包括个人资料、已验证邮箱、OAuth 绑定、企业成员关系、密钥公开标识及用量、充值订单、钱包流水、开票元数据（不含 PDF 文件）、工单及回复、个人通知、视频任务和按 500 条分页流式导出的模型用量。金额字段后缀为 `_units` 时按十亿分之一元的整数文本保存。导出不含密钥明文、密码哈希、验证码、提示词和上游凭证。下载文件包含个人信息，请妥善保管。

## 注销与人工审核

活跃普通用户先导出需要保留的数据，再选择「注销账号」：

- **已验证本地用户**：输入独立的注销邮件验证码、当前密码及完整用户名。
- **未验证或邮箱不唯一本地用户**：输入当前密码及完整用户名（无需邮箱验证码）。
- **OAuth 用户**：须在最近 15 分钟内重新通过 OAuth 登录后输入完整用户名确认。

服务端在事务内复核账号、口令版本、验证凭证、余额及在途状态。

- 有正余额或欠款时，请联系管理员人工核对流水、处理退款或结清欠款。系统不会自动清零、放弃余额或核销欠款。
- 充值未完成、退款处理中、争议、订单同步异常、计费预留、待处理发票、未结束视频任务或企业关联均阻止注销。请先完成对账、处理任务或交接企业资源，再重新打开个人设置。
- 成功后（以及管理员删除用户时）共享匿名化流程会清空邮箱与密码哈希、递增会话版本、撤销所属密钥、解除 OAuth 与验证邮箱绑定、清理验证码与请求轨迹及个人通知、脱敏工单主题与回复并关闭工单，同时刷新数据面。`users.username`、订单、钱包流水、开票元数据与账务记录保留用于法规审计、已销户保护触发器及延迟对账。此操作不可自助恢复。

## 部署与接口

迁移 63 创建 `account_verified_emails`、`account_challenges`、`account_rate_limits`。部署须完成当前全部迁移，包括钱包发票表。缺少必要业务表时状态查询会拒绝操作。所有副本应共用数据库和稳定的 `GATEWAY_ADMIN_SECRET`。配置可信反向代理和 SMTP 服务（`SMTP_HOST`、`SMTP_PORT`、`SMTP_USER`、`SMTP_PASS`、`SMTP_FROM`）。未配置 SMTP 时无法交付找回邮件。请勿在生产开启开发验证码回显。

| 方法和路径 | 用途 |
| --- | --- |
| POST /api/v1/auth/forgot-password | 提交 email。格式有效且未触发 IP 限流时统一返回 202，不披露账号状态或投递结果 |
| POST /api/v1/auth/reset-password | 提交 email、code、new_password |
| GET /api/v1/user/account | 当前登录者的账号类型、验证情况、余额及注销资格 |
| GET /api/v1/user/account/export | 当前登录者的 JSON 下载 |
| POST /api/v1/user/account/code | purpose 取 verify 或 close |
| POST /api/v1/user/account/verify | 提交 password 和 code |
| POST /api/v1/user/account/close | 提交 password、code、confirm，confirm 须为当前用户名 |

写请求使用同源 JSON，个人接口使用已登录会话及现有 CSRF 机制。找回请求按来源 IP 每分钟最多 5 次，单邮箱每分钟最多 1 次、每小时最多 5 次。验证码按账号、邮箱、密码版本和用途绑定，数据库保存带密钥的摘要，有效期 10 分钟，最多尝试 5 次。重新签发会替换同用途旧码。成功后清除该用户全部未用挑战。

## 定向验证

```sh
/usr/local/go/bin/go test ./internal/storage ./internal/controlplane -run 'Test(AccountLifecycle|Flow63|RegisterKeepsVerification)' -count=1
cd web
node_modules/.bin/vitest run AccountLifecycle AuthPage LoginModal
node_modules/.bin/eslint src/components/{AuthPage,LoginModal,AccountManageModal,account/AccountLifecycleTab,account/LoginWithRecovery,account/AccountLifecycle.test}.jsx --max-warnings 0
```

Go 单元测试使用内存 SQLite 和测试邮件接收器。PostgreSQL 回归用例为 integration 标签下的 TestPostgresFlow63，仅可在独立临时数据库运行。
