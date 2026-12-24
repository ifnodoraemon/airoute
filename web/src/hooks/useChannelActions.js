import { useCallback } from 'react';
import useChannelSave from './useChannelSave';
import useChannelProbe from './useChannelProbe';
import useChannelForm from './useChannelForm';
import { emptyChannel } from '../lib/providerPresets';
import {
  useChannelDraftActions,
  useChannelOperations,
} from './useChannelActionHelpers';

// The channel (provider) domain: the create/edit form, the probe, the per-row and
// batch operations, and the latency table they fill.
//
// Extracted from App.jsx, where this was roughly 470 lines of state and handlers
// interleaved with the render tree. The hook takes the few things it does not own
// — the toast, the language, the channel list, the console refresh — as options.
export function useChannelActions({ channels = [], showToast, isZh, refresh }) {
  const form = useChannelForm({});
  const {
    batchTesting, cancelProbe, channelLatencies, editingChannelId, newChannel, probeAlert, probeRef, probing,
    selectedChannelIds, setBatchTesting, setChannelDraft, setChannelLatencies, setEditingChannelId,
    setModalVisibility, setNewChannel, setProbeAlert, setProbing, setSelectedChannelIds, setShowChannelModal,
    setSubmittingChannel, setTestingId, showChannelModal, submittingChannel, testingId,
  } = form;

  const { handleProbeChannel } = useChannelProbe({
    cancelProbe, editingChannelId, isZh, newChannel, probeRef, setChannelDraft, setProbeAlert, setProbing,
    showToast,
  });

  const { handleCreateChannel } = useChannelSave({
    editingChannelId, isZh, newChannel, refresh, setEditingChannelId, setNewChannel, setProbeAlert,
    setShowChannelModal, setSubmittingChannel, showToast, submittingChannel,
  });

  const draftActions = useChannelDraftActions({
    isZh, setEditingChannelId, setNewChannel, setProbeAlert, setShowChannelModal, showToast,
  });

  const operations = useChannelOperations({
    channels, isZh, refresh, selectedChannelIds, setBatchTesting, setChannelLatencies,
    setSelectedChannelIds, setTestingId, showToast,
  });

  // Clear the tenant-scoped parts on logout: the selection and the measured
  // latencies belong to the session that measured them.
  const reset = useCallback(() => {
    setShowChannelModal(false);
    setEditingChannelId(null);
    setProbeAlert(null);
    setNewChannel(emptyChannel());
    setSelectedChannelIds([]);
    setChannelLatencies({});
    setTestingId(null);
    setBatchTesting(false);
  }, [setBatchTesting, setChannelLatencies, setEditingChannelId, setNewChannel, setProbeAlert, setSelectedChannelIds, setShowChannelModal, setTestingId]);

  return {
    showChannelModal, editingChannelId, newChannel, submittingChannel, probing, probeAlert,
    testingId, batchTesting, channelLatencies, selectedChannelIds,
    setNewChannel, setShowChannelModal: setModalVisibility, setEditingChannelId,
    setSelectedChannelIds, setProbeAlert,
    handleProbeChannel, handleCreateChannel, ...draftActions, ...operations, reset,
  };
}
