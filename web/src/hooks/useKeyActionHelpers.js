import { useCallback } from 'react';
import { apiFetch, apiJSON } from '../api/client';
import { apiMutation } from '../api/mutation';
import { keyDisplayRef } from '../lib/apiKey';
import { requestConfirm } from '../lib/confirmBus';

function buildCreateKeyPayload(newKey, adminUser, clampRpm, clampTpm) {
  const isAdmin = adminUser?.role === 'admin';
  const requestedRpm = Number(newKey.rpm) || 0;
  const requestedTpm = Number(newKey.tpm) || 0;
  const payload = {
    allowed_models: newKey.allowed_models || [],
    budget: Number(newKey.budget) || 0,
    group_name: newKey.group_name,
    rpm: isAdmin ? Math.max(0, requestedRpm) : clampRpm(requestedRpm),
    tpm: isAdmin ? Math.max(0, requestedTpm) : clampTpm(requestedTpm),
  };
  if (isAdmin) {
    payload.tenant_id = newKey.tenant_id.trim();
    payload.key = newKey.key || '';
    // The self-service endpoint has no such field; sending it there would be a
    // silently ignored key, so the console only offers it to administrators.
    if (newKey.format_validation) {
      payload.format_validation = newKey.format_validation;
    }
  }
  return { payload, isAdmin, requestedRpm, requestedTpm };
}

export async function runCreateKey({
  adminUser, clampRpm, clampTpm, isZh, newKey, refresh, setCreatedKey,
  setShowKeyModal, setSubmittingKey, showToast,
}) {
  const isAdmin = adminUser?.role === 'admin';
  if (isAdmin && !(newKey.tenant_id || '').trim()) {
    showToast(isZh ? '请输入密钥名称' : 'Please enter key name', 'warning');
    return;
  }
  const { payload, requestedRpm, requestedTpm } = buildCreateKeyPayload(newKey, adminUser, clampRpm, clampTpm);
  setSubmittingKey(true);
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/keys', 'POST', payload, apiFetch);
    if (requestSucceeded) {
      const created = data.data || {};
      showToast(isZh ? 'API 访问密钥创建成功' : 'API access key created successfully', 'success');
      // Keep the dialog open: the plaintext credential exists only in this
      // response, so this is the single chance to show it. Re-open it explicitly:
      // a dismissal may have slipped through while the request was in flight.
      setShowKeyModal(true);
      setCreatedKey({
        key: created.key || '',
        keyId: created.key_id || '',
        tenant: created.tenant_id || (adminUser?.username || ''),
        rpm: created.rpm ?? payload.rpm,
        tpm: created.tpm ?? payload.tpm,
        quotaAdjusted: !isAdmin && (payload.rpm !== requestedRpm || payload.tpm !== requestedTpm),
      });
      refresh();
    } else {
      showToast((isZh ? '创建失败: ' : 'Creation failed: ') + (data.error || (isZh ? '未知错误' : 'Unknown error')), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  } finally {
    setSubmittingKey(false);
  }
}

export async function runUpdateKeyGroup({ isZh, keyId, newGroup, refresh, showToast }) {
  try {
    const { data, ok: requestSucceeded } = await apiMutation(`/api/v1/admin/keys/${keyId}`, 'PUT', { group_name: newGroup }, apiFetch);
    if (requestSucceeded) {
      showToast(isZh ? `密钥计费分组已成功调整为 [${newGroup}]` : `Key billing group updated to [${newGroup}]`, 'success');
      refresh();
    } else {
      showToast((isZh ? '调整分组失败: ' : 'Update group failed: ') + (data.error || (isZh ? '未知错误' : 'Unknown error')), 'error');
    }
  } catch (err) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + err.message, 'error');
  }
}

export async function runDeleteKey({ id, isZh, refresh, showToast }) {
  if (!(await requestConfirm({ title: isZh ? '注销访问密钥' : 'Revoke API key', description: isZh ? '确认注销该客户端访问密钥？' : 'Are you sure you want to revoke this API key?' }))) return;
  try {
    await apiJSON(`/api/v1/admin/keys/${id}`, { method: 'DELETE' });
    showToast(isZh ? '客户端访问密钥已注销' : 'Client API key revoked', 'info');
    refresh();
  } catch (err) {
    showToast((isZh ? '注销密钥失败: ' : 'Failed to revoke key: ') + err.message, 'error');
  }
}

export async function runToggleKeyStatus({ isZh, k, refresh, showToast }) {
  const nextStatus = k.status === 'disabled' ? 'active' : 'disabled';
  const actionText = nextStatus === 'active' ? (isZh ? '启用' : 'enable') : (isZh ? '禁用/停用' : 'disable');
  // Name the key by its public identifier: the list no longer carries a credential.
  const keyRef = keyDisplayRef(k);
  try {
    await apiJSON(`/api/v1/admin/keys/${k.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: nextStatus }),
    });
    showToast(
      isZh
        ? `已${actionText}密钥 ${keyRef}，集群毫秒级热同步完成`
        : `Key ${keyRef} status set to ${nextStatus}, cluster synced`,
      'success',
    );
    refresh();
  } catch (err) {
    showToast(`${actionText} ${isZh ? '失败: ' : 'failed: '}${err.message}`, 'error');
  }
}

export async function runBatchDeleteKeys({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast }) {
  if (selectedKeyIds.length === 0) return;
  if (!(await requestConfirm({ title: isZh ? '批量注销密钥' : 'Revoke API keys', description: isZh ? `确认批量注销选中的 ${selectedKeyIds.length} 个 API 密钥？` : `Confirm revoke selected ${selectedKeyIds.length} API keys?` }))) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/keys/batch-delete', 'POST', { ids: selectedKeyIds }, apiFetch);
    if (requestSucceeded) {
      showToast(data.message || (isZh ? '已批量注销密钥' : 'Selected keys revoked'), 'success');
      setSelectedKeyIds([]);
      refresh();
    } else {
      showToast(data.error || (isZh ? '批量注销失败' : 'Failed to revoke keys'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

export async function runBatchStatusKeys({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast, status }) {
  if (selectedKeyIds.length === 0) return;
  try {
    const { data, ok: requestSucceeded } = await apiMutation('/api/v1/admin/keys/batch-status', 'POST', { ids: selectedKeyIds, status }, apiFetch);
    if (requestSucceeded) {
      showToast(data.message || (isZh ? '批量状态更新成功' : 'Batch status update successful'), 'success');
      setSelectedKeyIds([]);
      refresh();
    } else {
      showToast(data.error || (isZh ? '更新失败' : 'Update failed'), 'error');
    }
  } catch (e) {
    showToast((isZh ? '请求异常: ' : 'Request error: ') + e.message, 'error');
  }
}

export function useKeyOperations({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast }) {
  const handleUpdateKeyGroup = useCallback(
    (keyId, newGroup) => runUpdateKeyGroup({ isZh, keyId, newGroup, refresh, showToast }),
    [isZh, showToast, refresh],
  );
  const handleDeleteKey = useCallback(
    (id) => runDeleteKey({ id, isZh, refresh, showToast }),
    [isZh, showToast, refresh],
  );
  const handleToggleKeyStatus = useCallback(
    (k) => runToggleKeyStatus({ isZh, k, refresh, showToast }),
    [isZh, showToast, refresh],
  );
  const handleBatchDeleteKeys = useCallback(
    () => runBatchDeleteKeys({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast }),
    [selectedKeyIds, isZh, showToast, refresh, setSelectedKeyIds],
  );
  const handleBatchStatusKeys = useCallback(
    (status) => runBatchStatusKeys({ isZh, refresh, selectedKeyIds, setSelectedKeyIds, showToast, status }),
    [selectedKeyIds, isZh, showToast, refresh, setSelectedKeyIds],
  );

  return {
    handleUpdateKeyGroup,
    handleDeleteKey,
    handleToggleKeyStatus,
    handleBatchDeleteKeys,
    handleBatchStatusKeys,
  };
}
