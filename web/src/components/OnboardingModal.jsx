import useModalA11y from '../hooks/useModalA11y';
import { OnboardingModalDialog, useOnboardingWizard } from './OnboardingModalParts';

export default function OnboardingModal({
  isOpen,
  onClose,
  keys = [],
  models = [],
  onNavigateToPlayground,
  onCreateKey,
  showToast,
  lang = 'zh',
}) {
  const isZh = lang === 'zh';
  const wizard = useOnboardingWizard({ isOpen, onClose, keys, models, showToast, isZh });

  // Escape goes through the guard as well (useModalA11y reads the callback via a ref).
  useModalA11y(isOpen, wizard.guard.requestClose);

  if (!isOpen) return null;

  return (
    <OnboardingModalDialog
      wizard={wizard}
      isZh={isZh}
      lang={lang}
      onCreateKey={onCreateKey}
      onNavigateToPlayground={onNavigateToPlayground}
    />
  );
}
