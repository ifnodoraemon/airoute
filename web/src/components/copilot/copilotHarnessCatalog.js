// Formal tool contracts (OpenAI standard schema) and benchmark presets
// for the Airoute AI Copilot agent harness.

export const COPILOT_HARNESS_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'get_cluster_telemetry',
      description: '获取 Airoute 网关当前集群的实时遥测快照，包括通道运行状态、熔断隔离、挂载模型列表、首字延迟(TTFT)、缓存命中率及总消费成本',
      parameters: {
        type: 'object',
        properties: {
          include_channels: {
            type: 'boolean',
            description: '是否包含各上游服务商渠道的详细状态与优先级配置，默认 true',
          },
          include_metrics: {
            type: 'boolean',
            description: '是否包含 TTFT、缓存命中率和请求量等统计指标，默认 true',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'diagnose_recent_errors',
      description: '查询并深度分析网关近期异常请求审计日志（HTTP 状态码 >= 400），提取报错分布、错误特征及根本原因(RCA)线索',
      parameters: {
        type: 'object',
        properties: {
          status_code_filter: {
            type: 'number',
            description: '按指定 HTTP 状态码过滤（如 429 速率限制、500 服务端异常、502 网关错误、504 超时）',
          },
          limit: {
            type: 'number',
            description: '返回的异常日志条数上限，默认 5 条',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'audit_routing_spof',
      description: '全面审计网关的模型路由拓扑架构与计费费率对应关系，检测单点故障 (SPOF) 风险以及路由与定价规则是否一一匹配',
      parameters: {
        type: 'object',
        properties: {
          target_model: {
            type: 'string',
            description: '指定待审计的模型名称。如果不填，则对当前挂载的全量模型路由进行全量审计',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'probe_upstream_channel',
      description: '巡检并探查指定或全部上游服务商通道的断路器熔断隔离状态、权重配比、优先级及关联的模型映射',
      parameters: {
        type: 'object',
        properties: {
          channel_name: {
            type: 'string',
            description: '目标上游通道名称（如 aliyun-bailian、volcengine、deepseek-official）。如果不填则探查全部通道',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'navigate_console_view',
      description: '在 Airoute 前端控制台中自动导航切换视图模块（如通道管理、模型路由、定价费率、审计日志、对账流水、Playground、API密钥、MCP广场、SkillHub 等）',
      parameters: {
        type: 'object',
        properties: {
          target_tab: {
            type: 'string',
            enum: ['dashboard', 'models', 'pricing', 'channels', 'reconciliation', 'keys', 'logs', 'skills', 'mcp', 'users', 'wallet', 'playground', 'docs'],
            description: '目标视图模块标识',
          },
          reason: {
            type: 'string',
            description: '导航跳转至该模块的原因或上下文说明',
          },
        },
        required: ['target_tab'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'generate_client_config',
      description: '为现代 AI 编程智能体与客户端（Cursor IDE、Claude Code CLI、Python OpenAI SDK、cURL）生成开箱即用的接入配置和环境变量',
      parameters: {
        type: 'object',
        properties: {
          client_type: {
            type: 'string',
            enum: ['cursor', 'claude_code', 'python', 'curl', 'all'],
            description: '目标客户端类型',
          },
          preferred_model: {
            type: 'string',
            description: '指定优先绑定的模型标识',
          },
        },
        required: ['client_type'],
      },
    },
  },
];

// Standard benchmark / task presets (SWE-bench / DeepSeek Eval Suite style)
export const HARNESS_BENCHMARKS = [
  {
    id: 'sre_health_audit',
    code: 'SRE-01',
    label: '集群健康巡检',
    enLabel: 'Cluster SRE Audit',
    description: '自动执行 get_cluster_telemetry 与 probe_upstream_channel，评估通道健康与熔断状态',
    prompt: '请启动集群全链路 SRE 巡检任务：获取当前所有上游通道的活跃度、断路器熔断状态和首字延迟(TTFT)，并给出健康度综合评估。',
  },
  {
    id: 'spof_topology_audit',
    code: 'SPOF-02',
    label: 'SPOF 拓扑审计',
    enLabel: 'Routing SPOF Audit',
    description: '自动执行 audit_routing_spof，扫描全量模型路由，识别缺乏备份服务商的脆弱模型与计费闭环',
    prompt: '请执行模型路由单点故障 (SPOF) 深度审计：核验挂载的各个模型是否具备主备容灾渠道，指出高危模型并提供主备优先级与故障转移优化建议。',
  },
  {
    id: 'finops_pricing_audit',
    code: 'FINOPS-03',
    label: '路由与定价匹配',
    enLabel: 'Route-Price Match',
    description: '核验模型路由与模型定价是否一一匹配，排查未挂载路由的定价和未配定价的路由',
    prompt: '请核验当前网关的模型路由与计费定价是否一一匹配：检查哪些路由未配置专属费率（正在按基准价计费）、哪些定价规则未挂载路由（无法分发使用），并给出闭环修复方案。',
  },
  {
    id: 'error_rca_diagnostic',
    code: 'RCA-04',
    label: '异常报错根因剖析',
    enLabel: 'Error RCA Diagnostic',
    description: '自动执行 diagnose_recent_errors，聚合 4xx/5xx 报错特征，定位 429 限流或 504 超时根因',
    prompt: '请分析网关近期记录的异常报错日志，按状态码分类归纳，并重点剖析 429 速率限制或 5xx 故障的根本原因，给出修复配置指引。',
  },
  {
    id: 'agent_onboarding_suite',
    code: 'SETUP-05',
    label: 'Cursor / Claude 接入',
    enLabel: 'Client Setup Suite',
    description: '自动执行 generate_client_config，生成 Cursor、Claude Code 与 Python 统一配置',
    prompt: '请为我生成 Cursor IDE、Claude Code CLI 以及 Python SDK 的全套标准化接入配置与环境变量说明。',
  },
];
