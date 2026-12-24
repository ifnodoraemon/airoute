import { useEffect } from 'react';

function inferCandidatePrices(model) {
  const lower = model.toLowerCase();
  if (lower.includes('image') || lower.includes('seedream') || lower.includes('dall-e') || lower.includes('flux')) {
    return { prompt_price: 0.10, completion_price: 0.10, cache_read_price: 0.01 };
  }
  if (lower.includes('video') || lower.includes('seedance') || lower.includes('wan') || lower.includes('kling') || lower.includes('cogvideo') || lower.includes('sora')) {
    return { prompt_price: 0.50, completion_price: 0.50, cache_read_price: 0.05 };
  }
  if (lower.includes('embed') || lower.includes('bge-') || lower.includes('rerank')) {
    return { prompt_price: 0.05, completion_price: 0.05, cache_read_price: 0.005 };
  }
  return { prompt_price: 2.0, completion_price: 8.0, cache_read_price: 0.2 };
}

function buildNewPriceForm(groupFilter, isZh) {
  return {
    model: '',
    group_name: groupFilter !== 'all' ? groupFilter : 'default',
    prompt_price: 2.0,
    completion_price: 8.0,
    cache_read_price: 0.2,
    fixed_price: 0.0,
    currency: 'CNY',
    off_peak_enabled: true,
    weekend_all_day: true,
    slots: [
      { id: `slot-${Date.now()}`, name: isZh ? '时段 1' : 'Slot 1', start: '00:00', end: '08:30', discount: 0.5, days: [] },
    ],
  };
}

function buildEditPriceForm(price, parseSlotsFromPrice, isZh) {
  return {
    model: price.model,
    group_name: price.group_name || 'default',
    prompt_price: price.prompt_price ?? 2.0,
    completion_price: price.completion_price ?? 8.0,
    cache_read_price: price.cache_read_price ?? 0.2,
    fixed_price: price.fixed_price ?? 0.0,
    currency: price.currency || 'CNY',
    off_peak_enabled: price.off_peak_enabled !== false,
    weekend_all_day: price.weekend_all_day !== false,
    slots: parseSlotsFromPrice(price, isZh),
  };
}

function toggleDayInSlots(slots, slotId, day) {
  return slots.map((s) => {
    if (s.id !== slotId) return s;
    const current = (!s.days || s.days.length === 0) ? [1, 2, 3, 4, 5, 6, 7] : [...s.days];
    let updated;
    if (current.includes(day)) {
      if (current.length === 1) return s; // Keep at least one day
      updated = current.filter((d) => d !== day);
    } else {
      updated = [...current, day].sort((a, b) => a - b);
    }
    if (updated.length === 7) updated = [];
    return { ...s, days: updated };
  });
}

export default function usePricingEditor({
  fetchPrices, formData, groupFilter, isZh, parseSlotsFromPrice, setEditingPrice, setFormData, setFormError,
  setShowModal
}) {
  useEffect(() => { fetchPrices(); }, [fetchPrices]);

  const handleSelectModelCandidate = (m) => {
    setFormData((prev) => ({ ...prev, model: m, ...inferCandidatePrices(m) }));
  };

  const handleOpenAdd = () => {
    setEditingPrice(null);
    setFormData(buildNewPriceForm(groupFilter, isZh));
    setFormError('');
    setShowModal(true);
  };

  const handleOpenEdit = (p) => {
    setEditingPrice(p);
    setFormData(buildEditPriceForm(p, parseSlotsFromPrice, isZh));
    setFormError('');
    setShowModal(true);
  };

  const handleAddSlot = () => {
    const nextId = `slot-${Date.now()}-${formData.slots.length + 1}`;
    setFormData((prev) => ({
      ...prev,
      slots: [
        ...prev.slots,
        {
          id: nextId,
          name: isZh ? `时段 ${prev.slots.length + 1}` : `Slot ${prev.slots.length + 1}`,
          start: '12:00',
          end: '14:00',
          discount: 0.8,
          days: [],
        },
      ],
    }));
  };

  const handleRemoveSlot = (slotId) => {
    setFormData((prev) => ({ ...prev, slots: prev.slots.filter((s) => s.id !== slotId) }));
  };

  const handleUpdateSlot = (slotId, field, value) => {
    setFormData((prev) => ({
      ...prev,
      slots: prev.slots.map((s) => (s.id === slotId ? { ...s, [field]: value } : s)),
    }));
  };

  const isDayActive = (slotDays, day) => !slotDays || slotDays.length === 0 || slotDays.includes(day);

  const toggleSlotDay = (slotId, day) => {
    setFormData((prev) => ({ ...prev, slots: toggleDayInSlots(prev.slots, slotId, day) }));
  };

  return {
    handleAddSlot, handleOpenAdd, handleOpenEdit, handleRemoveSlot, handleSelectModelCandidate,
    handleUpdateSlot, isDayActive, toggleSlotDay,
  };
}
