import useModalA11y from '../hooks/useModalA11y';
import useFormDirty from '../hooks/useFormDirty';
import useUnsavedGuard from '../hooks/useUnsavedGuard';
import DiscardChangesDialog from './DiscardChangesDialog';
import { KeyCreatedView, KeyCreateForm } from './KeyModalSections';

export default function KeyModal({
  isOpen, onClose, newKey, setNewKey, pricingGroups = ['default'], groupMultipliers = {},
  adminUser, onSubmit, submitting = false, createdKey = null, onCopy, lang = 'zh', t,
}) {
  // Dismissing the dialog must not silently drop a half-filled key form.
  const isDirty = useFormDirty(isOpen, newKey);
  const { confirming, requestClose, keepEditing, discard } = useUnsavedGuard({ isOpen, isDirty, onClose });
  const guardedClose = () => {
    if (createdKey) {
      onClose?.();
      return;
    }
    if (submitting) return;
    requestClose();
  };
  useModalA11y(isOpen, guardedClose);

  if (!isOpen) return null;
  const isZh = lang === 'zh';
  const isAdmin = adminUser?.role === 'admin';

  // The plaintext credential is only ever available in the creation response.
  if (createdKey) {
    return (
      <KeyCreatedView
        createdKey={createdKey}
        guardedClose={guardedClose}
        onCopy={onCopy}
        isZh={isZh}
        t={t}
      />
    );
  }

  return (
    <div
      className="fixed inset-0 bg-slate-900/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) guardedClose();
      }}
    >
      <KeyCreateForm
        onSubmit={onSubmit}
        submitting={submitting}
        guardedClose={guardedClose}
        isAdmin={isAdmin}
        newKey={newKey}
        setNewKey={setNewKey}
        pricingGroups={pricingGroups}
        groupMultipliers={groupMultipliers}
        adminUser={adminUser}
        isDirty={isDirty}
        isZh={isZh}
        t={t}
      />
      <DiscardChangesDialog
        open={confirming}
        onKeepEditing={keepEditing}
        onDiscard={discard}
        lang={lang}
        title={isZh ? '放弃未保存的密钥配置？' : 'Discard this key draft?'}
      />
    </div>
  );
}
