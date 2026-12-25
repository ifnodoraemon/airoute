// Shared normalization for the official OpenAI Video object. The gateway only
// persists the documented statuses, but older provider payloads and gateway
// terminal states are folded onto the same vocabulary here.

export const STATUS_LABELS = {
  queued: ['排队中', 'Queued'],
  in_progress: ['生成中', 'In progress'],
  completed: ['已完成', 'Completed'],
  failed: ['失败', 'Failed'],
  cancelled: ['已取消', 'Cancelled'],
  expired: ['已过期', 'Expired'],
};

const FAILED_STATUSES = ['failed', 'cancelled', 'canceled', 'expired'];

export function normalizeStatus(raw) {
  const status = String(raw || '').toLowerCase();
  if (['pending', 'submitted'].includes(status)) return 'queued';
  if (['running', 'processing'].includes(status)) return 'in_progress';
  if (['succeeded', 'success', 'done'].includes(status)) return 'completed';
  if (status === 'canceled') return 'cancelled';
  if (['error', 'rejected'].includes(status)) return 'failed';
  return status;
}

export function normalizeVideo(raw = {}) {
  const status = normalizeStatus(raw.status || raw.state);
  const error = raw.error;
  const message = String(error?.message || (typeof error === 'string' ? error : '') || '');
  return {
    id: raw.id || raw.task_id || '',
    status,
    failed: FAILED_STATUSES.includes(status) || Boolean(error),
    complete: status === 'completed',
    progress: Number.isFinite(raw.progress) ? raw.progress : 0,
    model: raw.model || '',
    seconds: raw.seconds || '',
    size: raw.size || '',
    prompt: raw.prompt || '',
    createdAt: raw.created_at,
    message,
  };
}

export function statusLabel(video, isZh) {
  const label = STATUS_LABELS[video.status];
  if (label) return label[isZh ? 0 : 1];
  if (video.id) return isZh ? '已受理' : 'Accepted';
  return isZh ? '未返回任务' : 'No video returned';
}

export function formatCreated(value) {
  if (value === undefined || value === null || value === '') return '';
  const date = typeof value === 'number'
    ? new Date(value < 1e12 ? value * 1000 : value)
    : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
}
