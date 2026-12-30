import { useRef, useState } from 'react';

function clampDragPosition({ initialX, initialY, dx, dy, width, height }) {
  const maxX = Math.max(12, window.innerWidth - width - 12);
  const maxY = Math.max(12, window.innerHeight - height - 12);
  return {
    x: Math.min(maxX, Math.max(12, initialX + dx)),
    y: Math.min(maxY, Math.max(12, initialY + dy)),
  };
}

function attachWindowDragListeners(onMove, onUp) {
  const handleUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', handleUp);
    window.removeEventListener('pointercancel', handleUp);
    onUp();
  };
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', handleUp);
  window.addEventListener('pointercancel', handleUp);
}

// The Copilot window is a movable panel when it is not expanded. The trigger
// itself lives in the console header, so no floating button position is kept.
export default function useCopilotDrag(isExpanded) {
  const [modalPos, setModalPos] = useState(null);
  const modalDragRef = useRef({ startX: 0, startY: 0, initialX: 0, initialY: 0, hasMoved: false });
  const modalRef = useRef(null);

  const handleModalHeaderPointerDown = (e) => {
    if (isExpanded || e.target.closest('button, select, input') || e.button !== 0) return;
    e.preventDefault();
    const rect = modalRef.current?.getBoundingClientRect();
    modalDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      initialX: rect ? rect.left : (window.innerWidth - 440),
      initialY: rect ? rect.top : (window.innerHeight - 660),
      hasMoved: false,
    };

    attachWindowDragListeners(
      (moveEvent) => {
        const dx = moveEvent.clientX - modalDragRef.current.startX;
        const dy = moveEvent.clientY - modalDragRef.current.startY;
        if (!modalDragRef.current.hasMoved && Math.hypot(dx, dy) > 4) {
          modalDragRef.current.hasMoved = true;
        }
        if (modalDragRef.current.hasMoved) {
          setModalPos(clampDragPosition({
            initialX: modalDragRef.current.initialX,
            initialY: modalDragRef.current.initialY,
            dx, dy,
            width: modalRef.current ? modalRef.current.offsetWidth : 420,
            height: modalRef.current ? modalRef.current.offsetHeight : 640,
          }));
        }
      },
      () => {},
    );
  };

  return { handleModalHeaderPointerDown, modalPos, modalRef };
}
