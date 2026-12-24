import { useState, useEffect, useRef } from 'react';

function readSavedBtnPos() {
  try {
    const saved = localStorage.getItem('airoute_copilot_btn_pos');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
        return parsed;
      }
    }
  } catch (e) {}
  return null;
}

function saveBtnPos(pos) {
  try {
    localStorage.setItem('airoute_copilot_btn_pos', JSON.stringify(pos));
  } catch (err) {}
}

function computeSafeBtnPos(prev) {
  if (!prev) {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1200;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    // Default: 96px from bottom (safely clears table pagination bar), 24px from right
    return { x: Math.max(16, w - 190), y: Math.max(16, h - 96) };
  }
  const w = window.innerWidth;
  const h = window.innerHeight;
  return {
    x: Math.min(Math.max(16, prev.x), Math.max(16, w - 180)),
    y: Math.min(Math.max(16, prev.y), Math.max(16, h - 56)),
  };
}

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

function useCopilotBtnDrag(onToggle) {
  const [btnPos, setBtnPos] = useState(readSavedBtnPos);
  const [isBtnDragging, setIsBtnDragging] = useState(false);
  const btnDragRef = useRef({ startX: 0, startY: 0, initialX: 0, initialY: 0, hasMoved: false });
  const justDraggedBtnRef = useRef(false);
  const btnRef = useRef(null);

  // Initialize and ensure safe button position on window resize
  useEffect(() => {
    const handleResize = () => setBtnPos(computeSafeBtnPos);
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleBtnPointerDown = (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const initialX = btnPos?.x ?? (window.innerWidth - 190);
    const initialY = btnPos?.y ?? (window.innerHeight - 96);
    btnDragRef.current = { startX: e.clientX, startY: e.clientY, initialX, initialY, hasMoved: false };

    attachWindowDragListeners(
      (moveEvent) => {
        const dx = moveEvent.clientX - btnDragRef.current.startX;
        const dy = moveEvent.clientY - btnDragRef.current.startY;
        if (!btnDragRef.current.hasMoved && Math.hypot(dx, dy) > 4) {
          btnDragRef.current.hasMoved = true;
          setIsBtnDragging(true);
        }
        if (btnDragRef.current.hasMoved) {
          setBtnPos(clampDragPosition({
            initialX: btnDragRef.current.initialX,
            initialY: btnDragRef.current.initialY,
            dx, dy,
            width: btnRef.current ? btnRef.current.offsetWidth : 160,
            height: btnRef.current ? btnRef.current.offsetHeight : 44,
          }));
        }
      },
      () => {
        if (!btnDragRef.current.hasMoved) return;
        setIsBtnDragging(false);
        justDraggedBtnRef.current = true;
        setTimeout(() => { justDraggedBtnRef.current = false; }, 120);
        setBtnPos((currentPos) => {
          if (currentPos) saveBtnPos(currentPos);
          return currentPos;
        });
      },
    );
  };

  const handleBtnClick = (e) => {
    if (justDraggedBtnRef.current || btnDragRef.current.hasMoved) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    onToggle();
  };

  return { btnPos, btnRef, handleBtnClick, handleBtnPointerDown, isBtnDragging };
}

function useCopilotModalDrag(isExpanded) {
  // Modal window draggable state (when not expanded)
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

export default function useCopilotDrag({ isExpanded, onToggle }) {
  const btnDrag = useCopilotBtnDrag(onToggle);
  const modalDrag = useCopilotModalDrag(isExpanded);
  return { ...btnDrag, ...modalDrag };
}
