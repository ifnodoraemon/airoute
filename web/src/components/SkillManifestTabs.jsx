import { Check, Copy, HardDrive, Server, Folder } from 'lucide-react';

function SkillStorageBanner({ manifestSkill, storageStatus, isZh }) {
  return (
    <div className="p-3 bg-subtle rounded-xl border border-light flex items-start justify-between gap-3 text-xs">
      <div className="space-y-1">
        <div className="font-semibold text-primary flex items-center gap-1.5">
          {storageStatus?.driver === 's3' ? (
            <>
              <Server className="w-4 h-4 text-emerald-600" />
              <span>{isZh ? '分布式对象存储已激活 (RustFS / S3: bucket ' : 'Distributed Object Storage Active (S3: bucket '}<code>{storageStatus.s3_bucket || 'skills'}</code>)</span>
            </>
          ) : (
            <>
              <HardDrive className="w-4 h-4 text-slate-500" />
              <span>{isZh ? '本地文件驱动已激活 (Local: ' : 'Local File Driver Active (Local: '}<code>{storageStatus?.local_path || 'data/skills_storage'}</code>)</span>
            </>
          )}
        </div>
        <p className="ui-meta">
          {storageStatus?.driver === 's3'
            ? (isZh ? '下载请求由网关直接签发 AWS SigV4 预签名临时 URL，302 重定向直连 RustFS 高速传输，完全释放网关带宽。' : 'Download requests are signed with AWS SigV4 presigned URLs and redirected 302 to RustFS high-speed transfer, offloading gateway bandwidth.')
            : (isZh ? '归档包由网关本地磁盘存储提供流式下载与持久化。配置 STORAGE_DRIVER=s3 可无缝切换至 RustFS 对象存储。' : 'Archive packages are streamed directly from gateway local disk. Set STORAGE_DRIVER=s3 to switch to RustFS.')}
        </p>
      </div>
      <span className="px-2 py-0.5 rounded-sm text-xs font-mono font-medium bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
        S3 Key: skills/{manifestSkill.id}.zip
      </span>
    </div>
  );
}

export function SkillManifestSkillMdTab({ manifestSkill, isZh }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between ui-meta px-1">
        <span>{isZh ? '纯业务 SOP 指令契约 (不包含客户端下载逻辑，三级渐进披露规范)' : 'Pure business SOP contract (3-tier progressive disclosure)'}</span>
        <span className="font-mono">{manifestSkill.manifest.length} {isZh ? '字符' : 'chars'}</span>
      </div>
      <div className="bg-code-bg text-code-text p-4 rounded-xl font-mono text-xs overflow-x-auto max-h-[55vh] border border-light">
        <pre>{manifestSkill.manifest}</pre>
      </div>
    </div>
  );
}

export function SkillManifestBundleTreeTab({ manifestSkill, storageStatus, origin, copiedKey, handleCopyText, isZh }) {
  return (
    <div className="space-y-4">
      <SkillStorageBanner manifestSkill={manifestSkill} storageStatus={storageStatus} isZh={isZh} />
      <div className="bg-code-bg text-code-text p-4 rounded-xl font-mono text-xs border border-light space-y-1.5">
        <div className="text-amber-400 font-bold flex items-center gap-1.5 pb-2 border-b border-gray-800">
          <Folder className="w-4 h-4" />
          <span>{manifestSkill.id}.zip ({isZh ? 'agentskills.io 标准封装包' : 'agentskills.io standard bundle'})</span>
        </div>
        <div className="pl-4 space-y-1 text-gray-300 text-xs">
          <div className="text-blue-400 flex items-center gap-1.5"><span>└── {manifestSkill.id}/</span></div>
          <div className="pl-6 space-y-1 text-gray-300">
            <div className="flex items-center justify-between text-emerald-300">
              <span>├── SKILL.md</span>
              <span className="text-gray-400 text-xs">{isZh ? '# 核心 SOP 流程契约与三级执行阶段' : '# Core SOP contract & 3-stage execution'}</span>
            </div>
            <div className="text-blue-300"><span>└── references/</span></div>
            <div className="pl-6 flex items-center justify-between text-sky-300">
              <span>    └── metadata.json</span>
              <span className="text-gray-400 text-xs">{isZh ? '# 技能描述、版本与作者元数据' : '# Skill description, version, and author metadata'}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="p-3 bg-subtle rounded-xl border border-light space-y-1.5 text-xs">
        <div className="flex items-center justify-between text-gray-700 dark:text-gray-300 font-medium">
          <span>{isZh ? '终端下载并解压命令 (Terminal Quickstart)' : 'Terminal Quickstart Download & Unzip'}</span>
          <button
            onClick={() => handleCopyText(`curl -sL ${origin}/api/v1/skills/${manifestSkill.id}/download -o ${manifestSkill.id}.zip && unzip -q -o ${manifestSkill.id}.zip -d skills/`, 'tree-curl')}
            className="text-xs text-amber-600 dark:text-amber-400 hover:underline inline-flex items-center gap-1"
          >
            {copiedKey === 'tree-curl' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {isZh ? '复制命令' : 'Copy Command'}
          </button>
        </div>
        <pre className="p-2 bg-code-bg text-code-text rounded-sm font-mono text-xs overflow-x-auto">
    {`curl -sL ${origin}/api/v1/skills/${manifestSkill.id}/download -o ${manifestSkill.id}.zip
    unzip -q -o ${manifestSkill.id}.zip -d skills/`}
        </pre>
      </div>
    </div>
  );
}

export function SkillManifestMetadataTab({ manifestSkill, storageStatus, copiedKey, handleCopyText, isZh }) {
  const baseMetadata = {
    schema_version: 'agentskills.io/v1',
    id: manifestSkill.id,
    name: manifestSkill.name,
    version: manifestSkill.version || '1.0.0',
    author: manifestSkill.author || 'Community Standard',
    category: manifestSkill.category,
    loading_mode: manifestSkill.loading_mode || 'lazy',
    tools: manifestSkill.tools || [],
    enabled: manifestSkill.enabled,
    storage: {
      artifact_key: `skills/${manifestSkill.id}.zip`,
      driver: storageStatus?.driver || 'local',
    },
  };
  const displayMetadata = {
    schema_version: baseMetadata.schema_version,
    id: baseMetadata.id,
    name: baseMetadata.name,
    description: manifestSkill.description,
    version: baseMetadata.version,
    author: baseMetadata.author,
    category: baseMetadata.category,
    loading_mode: baseMetadata.loading_mode,
    tools: baseMetadata.tools,
    enabled: baseMetadata.enabled,
    storage: baseMetadata.storage,
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between ui-meta px-1">
        <span>{isZh ? 'agentskills.io 元数据声明契约' : 'agentskills.io Metadata Contract'}</span>
        <button
          onClick={() => handleCopyText(JSON.stringify(baseMetadata, null, 2), 'meta-json')}
          className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 hover:underline"
        >
          {copiedKey === 'meta-json' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
          <span>{copiedKey === 'meta-json' ? (isZh ? '已复制' : 'Copied') : (isZh ? '复制 JSON' : 'Copy JSON')}</span>
        </button>
      </div>
      <div className="bg-code-bg text-code-text p-4 rounded-xl font-mono text-xs overflow-x-auto max-h-[55vh] border border-light">
        <pre>{JSON.stringify(displayMetadata, null, 2)}</pre>
      </div>
    </div>
  );
}
