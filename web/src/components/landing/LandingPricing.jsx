function billingRows(isZh) {
  return [
    {
      name: 'OpenAI GPT · Google Gemini · Qwen / GLM',
      modality: isZh ? '对话与多模态' : 'Chat & Multimodal',
      unit: isZh ? '每百万 Token' : 'Per 1M tokens',
      dimension: isZh ? '输入 / 输出 / 缓存读取分档核算' : 'Input / output / cached-read tiers',
      policy: isZh ? '支持前缀缓存减免与闲时折扣' : 'Prefix cache discount & off-peak slots',
    },
    {
      name: 'Anthropic Claude · DeepSeek Reasoning',
      modality: isZh ? '深度推理与编码' : 'Reasoning & Coding',
      unit: isZh ? '每百万 Token' : 'Per 1M tokens',
      dimension: isZh ? '输入 / 输出 / 推理思考 Token 独立计量' : 'Separate input, output & reasoning tokens',
      policy: isZh ? '支持缓存写入/读取费率与分组倍率' : 'Cache write/read rates & group multipliers',
    },
    {
      name: 'OpenAI Image · FLUX · Seedream',
      modality: isZh ? '图像生成与编辑' : 'Image Generation',
      unit: isZh ? '按张 / Token' : 'Per image / token',
      dimension: isZh ? '按固定单价或上游回传 Token 核算' : 'Fixed per-image or upstream token metering',
      policy: isZh ? '支持租户分组倍率与单 Key 预算上限' : 'Group multipliers & per-key budget caps',
    },
    {
      name: 'OpenAI Audio · CosyVoice · Whisper',
      modality: isZh ? '实时语音与转写' : 'Speech & Audio',
      unit: isZh ? '按时长 / 字符' : 'Per duration / char',
      dimension: isZh ? '按音频秒数、字符量或 Token 计量' : 'Audio seconds, characters, or tokens',
      policy: isZh ? '支持渠道采购价对照与毛利审计' : 'Supplier cost spread & margin audit',
    },
    {
      name: 'OpenAI Sora · Kling · Seedance / Wan',
      modality: isZh ? '异步视频生成' : 'Async Video',
      unit: isZh ? '按任务 / 时长' : 'Per job / duration',
      dimension: isZh ? '异步任务提交预扣，完成后精确结算' : 'Pre-authorized on submit, settled on finish',
      policy: isZh ? '失败任务自动释放预扣额度' : 'Automatic release on failed tasks',
    },
  ];
}

export default function LandingPricing({ isZh }) {
  const rows = billingRows(isZh);
  return (
    <section id="pricing" className="py-20 sm:py-24 px-6 max-w-6xl mx-auto w-full space-y-10 border-t border-light">
      <div className="text-center max-w-2xl mx-auto space-y-2.5">
        <span className="text-xs font-mono font-medium text-brand-active">FINOPS & METERING</span>
        <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-primary">
          {isZh ? '模型矩阵与透明计费机制' : 'Model Matrix & Transparent Metering'}
        </h2>
        <p className="text-sm text-secondary">
          {isZh
            ? '支持多时段闲时阶梯折扣、租户分组倍率与供应商采购对账；实际单价以本部署控制台「模型定价」为准。'
            : 'Supports scheduled off-peak discounts, tenant tier multipliers, and supplier reconciliation; live unit rates follow console pricing.'}
        </p>
      </div>
      <div className="ui-card overflow-x-auto">
        <table className="w-full text-left text-xs min-w-[680px]">
          <thead>
            <tr className="bg-subtle/70">
              <th className="ui-th">{isZh ? '厂商与模型生态' : 'Providers & Lineup'}</th>
              <th className="ui-th">{isZh ? '计费单位' : 'Unit'}</th>
              <th className="ui-th">{isZh ? '计量与核算维度' : 'Metering dimension'}</th>
              <th className="ui-th">{isZh ? '优惠与治理策略' : 'Discount & policy'}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.name} className="ui-tr-hover">
                <td className="ui-td">
                  <div className="font-semibold text-primary font-mono text-xs">{row.name}</div>
                  <div className="text-[11px] text-secondary mt-0.5">{row.modality}</div>
                </td>
                <td className="ui-td font-mono text-xs text-primary">{row.unit}</td>
                <td className="ui-td text-secondary">{row.dimension}</td>
                <td className="ui-td">
                  <span className="inline-flex items-center rounded-md border border-brand/20 bg-brand-selected px-2 py-0.5 text-[11px] font-medium text-brand-active">
                    {row.policy}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
