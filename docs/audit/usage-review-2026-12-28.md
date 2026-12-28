# Airoute 用量与计费审查

审查基线为 `50f7eb4`。范围是文本推理、缓存、思考、流式用量、Gemini 批任务、定价与结算、用量概览。未逐个核验图片、音视频及所有异步任务，也未使用真实上游、生产账单或生产数据库。金额为合成样本在现有计价函数中的输出，不能据此认定发生了线上错扣。

## 修复记录

以下问题描述对应审查时的基线。修复后，Anthropic 分档样本在流式、非流式和通用解析均记录输入 330、写入 300、其中一小时写入 100。Gemini 普通与批处理路径均记录输入 110、输出 25、缓存读取 60、总计 135。同步批量向量按条目处理缺失数据，显式零值按上游数据保留。

新请求通过现有审计快照携带用量和费用明细。查询仅使用请求时保存的价格和已记录的金额。旧记录缺少明细时保留未拆分金额，不改写既有账单。接口见 [用量查询](../API_REFERENCE.md#usage-reports)。

## 决策

保留现有 `model.Usage`、`CalculateCostWithCacheTiers` 和按 `billing_id` 幂等结算的链路。先统一同一协议不同入口的用量转换，再开放按密钥查询。计量修正属于未来请求的行为变更，历史账务调整需要独立核对原始凭证。

## 优先修复的三个问题

### 1. Anthropic 缓存只返回分档时，流式和非流式结果不同

输入 10、缓存读取 20、写入 5 分钟 200、写入 1 小时 100、输出 5。模拟上游省略顶层 `cache_creation_input_tokens`，只提供 `cache_creation` 的两个分档。流式样本在 `message_start` 提供输入和缓存，在 `message_delta` 提供输出。此差异针对兼容上游的部分字段，不能推断标准完整响应也受影响。

| 入口 | 输入总量 | 写入总量 | 其中 1 小时 |
|---|---:|---:|---:|
| [Anthropic 非流式](../../internal/provider/usage_mapping.go#L16) | 330 | 300 | 100 |
| [Anthropic 转 Chat 流式](../../internal/provider/anthropic_stream.go#L171) | 30 | 100 | 100 |
| [通用 JSON 解析](../../internal/model/usage.go#L35) | 30 | 300 | 100 |

流式解析没有把两个分档之和计入输入。通用解析先累加顶层写入量，之后才补齐分档。计价器将写入量限制在扣除读取后的剩余输入内，因此错误会传到费用。

修复时先求顶层写入与分档和的较大值，再合并 Anthropic 输入。对已经包含缓存的 OpenAI prompt 保持总量。流式事件逐字段合并，避免把重复的累计用量相加。回归覆盖仅分档、完整字段、分档与总量不一致、重复事件、原生透传和协议转换。

### 2. Gemini 批处理忽略工具输入和缓存读取

输入样本为 `promptTokenCount=100`、`cachedContentTokenCount=60`、`toolUsePromptTokenCount=10`、`candidatesTokenCount=20`、`thoughtsTokenCount=5`、`totalTokenCount=135`。

| 入口 | 输入 | 输出 | 缓存读取 | 总计 |
|---|---:|---:|---:|---:|
| [普通请求](../../internal/provider/usage_mapping.go#L70) | 110 | 25 | 60 | 135 |
| [批处理](../../internal/api/gemini_batch.go#L91) | 100 | 25 | 0 | 135 |

批处理少记工具输入，缓存命中按普通输入参与计价。两种偏差方向相反，最终影响取决于定价和实际用量。[JSONL 文件聚合](../../internal/api/gemini_batch_files.go#L61)和[文件汇总](../../internal/api/gemini_batch.go#L65)也只累加输入、输出和总量。

修复时普通请求和批处理共用 Gemini 转换函数，内联、单文件、多文件统一累加明细。回归验证同一条记录经三条路径得到相同用量。另测多个独立条目、混合缺失、重复轮询和失败重试，避免重复记账。

### 3. Gemini 同步批量向量接口的估算条件失效

[batchEmbedContents](../../internal/api/gemini_batch.go#L46) 只在解析结果为 nil 时估算。对合法响应 `{"embeddings":[{"values":[0.1]}]}`，临时用例得到非 nil 的空用量对象，输入为 0，无法触发请求估算。按 Token 定价时可能漏计，固定费用仍按现有规则处理。该分支还会将真实上游用量一律标为 estimated。

修复时显式保留用量字段是否存在，区分缺失、明确为零和解析失败。只对缺失部分按实际请求内容估算，避免把响应向量或 JSON 包装作为输入。分别测试有用量、缺失、零值和部分返回场景，核对日志来源与结算。

## 金额复现

使用 [priceUsageTokens](../../internal/billing/engine_cost.go#L134) 的基础价，单位为元／百万 Token。输入 10、输出 20、缓存读取 1，写入按现有 1.25 倍和 2 倍，固定费为零，无分组或时段折扣。以下结果由解析样本的计数分别代入计价函数得出，未发起扣款。

| 样本 | 普通请求（元） | 对比路径（元） | 差值（元） |
|---|---:|---:|---:|
| Anthropic 流式 | 0.00472000 | 0.00032000 | -0.00440000 |
| Gemini 批处理 | 0.00106000 | 0.00150000 | +0.00044000 |

## 查询层与账务边界

- [用量入库](../../internal/api/usage_prepare.go#L71)保留输入、输出、缓存读取、总量、用量来源和价格快照。缓存写入依赖价格快照，思考明细依赖可选的思考追踪。新查询需区分历史明细缺失和真实零值，估算来源也应可见。
- [用量概览](../../internal/storage/repository.go#L181)汇总日志费用。[缓存节省](../../internal/storage/repository.go#L248)按当前默认价格重算，调价会改变历史显示。建议标明估算口径，历史实际费用继续使用已落账金额，避免按当前费率回算。
- [结算](../../internal/api/usage_record.go#L48)对审计与结算使用同一 billing_id。现有测试覆盖重复投递、并发结算和余额不足。幂等只能防止同一笔重复扣款，无法修正上游解析错误。
- [用户统计](../../internal/controlplane/admin_overview.go#L14)按所属密钥隔离。后续密钥自查应从鉴权上下文获取唯一密钥范围。用户、管理员、密钥三类接口共用查询逻辑，分别限定可用维度。时间窗口使用 UTC 左闭右开区间。区分窗口费用、周期预算、钱包余额以及已结算和处理中金额。

## 修复前的验证范围

运行 `go test ./internal/{model,provider,api,billing,storage,controlplane,router}`，七个包均通过。另以临时 Go overlay 对上述样本调用真实解析与计价函数，流式路径使用本地模拟服务器。临时用例用于观察差异，未纳入常规测试。未单独运行竞态检测或真实 PostgreSQL、Redis 集成验证。实施修复时应把样本转为固定断言，补充预授权、结算、审计和用量查询的一致性测试。

## 修复后的验收

- [用量报表端到端测试](../../internal/api/usage_accounting_test.go)从模拟 SSE 进入实际网关处理器，校验费用、缓存写入分档及聚合报表。样本报表合计 335 个 Token，费用 0.00472 元。
- [批处理测试](../../internal/api/gemini_batch_usage_test.go)覆盖工具输入、缓存、思考、缺失估算、显式零值及重复嵌套。[文件回归](../../internal/api/gemini_batch_files_test.go)覆盖 JSONL 汇总和重复轮询。
- [密钥查询](../../internal/api/usage_http_test.go)覆盖已结算费用、预算耗尽、禁用密钥及查询后计数不变。[会话隔离](../../internal/controlplane/usage_service_test.go)检查越权请求、公开 ID 和聚合维度。
- [存储测试](../../internal/storage/usage_report_test.go)在 SQLite 和隔离的 PostgreSQL 实例核对时间边界、历史费用、来源和精度。验证包含 Redis 集成套件，未连接生产库。
