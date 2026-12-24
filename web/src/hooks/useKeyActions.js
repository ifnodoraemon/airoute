import { useCallback, useState } from 'react';
import { copyToClipboard as crossOriginCopy } from '../config';
import { runCreateKey, useKeyOperations } from './useKeyActionHelpers';

// Self-service key quotas. The gateway applies these to keys created through the
// personal-key endpoint, and clamps rather than rejects: the form states the same
// numbers up front instead of pretending 0 means "unlimited" for everyone.
// An unlimited key is an administrator decision, so only the admin form offers it.
export const SELF_SERVICE_DEFAULT_RPM = 60;
export const SELF_SERVICE_MAX_RPM = 6000;
export const SELF_SERVICE_DEFAULT_TPM = 100000;
export const SELF_SERVICE_MAX_TPM = 10000000;

export function clampSelfServiceRpm(value) {
  const parsed = Number.isFinite(Number(value)) ? Math.floor(Number(value)) : 0;
  if (parsed <= 0) return SELF_SERVICE_DEFAULT_RPM;
  return Math.min(parsed, SELF_SERVICE_MAX_RPM);
}

export function clampSelfServiceTpm(value) {
  const parsed = Number.isFinite(Number(value)) ? Math.floor(Number(value)) : 0;
  if (parsed <= 0) return SELF_SERVICE_DEFAULT_TPM;
  return Math.min(parsed, SELF_SERVICE_MAX_TPM);
}

function emptyKey(adminUser, isZh, keyCount) {
  const isAdmin = adminUser?.role === 'admin';
  const tenantNum = (keyCount || 0) + 1;
  return {
    // Only an administrator chooses the tenant; for a self-service key the gateway
    // derives it from the account, so the form keeps it empty and never sends it.
    tenant_id: isAdmin ? (isZh ? `密钥-${tenantNum}` : `Key-${tenantNum}`) : '',
    key: '',
    // 0 means "unlimited" for an admin-created key only.
    rpm: isAdmin ? 0 : SELF_SERVICE_DEFAULT_RPM,
    tpm: isAdmin ? 0 : SELF_SERVICE_DEFAULT_TPM,
    budget: 0,
    allowed_models: [],
    group_name: isAdmin ? 'default' : (adminUser?.group_name || 'default'),
    // Empty follows the gateway-wide model_validation.default_level; the admin
    // create form may pin it per key. Only the admin endpoint accepts it.
    format_validation: '',
  };
}

// The API key domain: the create form, the per-row operations, the batch
// operations, and the copy feedback. Credentials are always generated server-side.
export function useKeyActions({ keys = [], adminUser, showToast, isZh, refresh }) {
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [newKey, setNewKey] = useState({ tenant_id: '', key: '', rpm: 60 });
  const [submittingKey, setSubmittingKey] = useState(false);
  const [selectedKeyIds, setSelectedKeyIds] = useState([]);
  const [copiedKey, setCopiedKey] = useState('');
  const [createdKey, setCreatedKey] = useState(null);

  const handleOpenCreateKey = useCallback(() => {
    setNewKey(emptyKey(adminUser, isZh, keys?.length || 0));
    setCreatedKey(null);
    setShowKeyModal(true);
  }, [adminUser, isZh, keys]);

  const handleCreateKey = useCallback(async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (submittingKey) return;
    await runCreateKey({
      adminUser, clampRpm: clampSelfServiceRpm, clampTpm: clampSelfServiceTpm, isZh,
      newKey, refresh, setCreatedKey, setShowKeyModal, setSubmittingKey, showToast,
    });
  }, [submittingKey, newKey, adminUser, isZh, showToast, refresh]);

  const operations = useKeyOperations({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast });

  // Reports whether the copy really happened so callers never close a one-time
  // credential dialog after a failed copy.
  const copyToClipboard = useCallback(async (txt) => {
    const copied = await crossOriginCopy(txt);
    if (!copied) {
      showToast(isZh ? '复制失败，请手动选中并复制' : 'Copy failed — select the text and copy it manually', 'error');
      return false;
    }
    setCopiedKey(txt);
    showToast(isZh ? '已成功复制到剪贴板！' : 'Copied to clipboard!', 'success');
    setTimeout(() => setCopiedKey(''), 2500);
    return true;
  }, [isZh, showToast]);

  const reset = useCallback(() => {
    setShowKeyModal(false);
    setCreatedKey(null);
    setSelectedKeyIds([]);
    setCopiedKey('');
  }, []);

  return {
    showKeyModal, newKey, submittingKey, selectedKeyIds, copiedKey, createdKey,
    setNewKey, setShowKeyModal, setSelectedKeyIds, setCopiedKey,
    handleOpenCreateKey, handleCreateKey, ...operations, copyToClipboard, reset,
  };
}
