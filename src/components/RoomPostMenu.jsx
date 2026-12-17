import { useEffect, useRef, useState } from 'react';

// Anchored "•••" menu for a room post's owner: Edit post / Delete post.
// Desktop: small popover next to the button. Mobile (<640px): bottom sheet
// that closes on outside tap, Escape, or a downward swipe.
export default function RoomPostMenu({ anchor, onEdit, onDelete, onClose }) {
  const menuRef = useRef(null);
  const touchRef = useRef({ y: 0, dy: 0 });
  const [isSheet, setIsSheet] = useState(() => window.innerWidth < 640);

  useEffect(() => {
    const onResize = () => setIsSheet(window.innerWidth < 640);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    const onPointerDown = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [onClose]);

  const onTouchStart = (event) => {
    touchRef.current = { y: event.touches[0].clientY, dy: 0 };
  };
  const onTouchMove = (event) => {
    const dy = Math.max(0, event.touches[0].clientY - touchRef.current.y);
    touchRef.current.dy = dy;
    if (menuRef.current) menuRef.current.style.transform = `translateY(${Math.min(dy, 140)}px)`;
  };
  const onTouchEnd = () => {
    if (touchRef.current.dy > 80) onClose();
    else if (menuRef.current) menuRef.current.style.transform = '';
    touchRef.current.dy = 0;
  };

  const items = (
    <>
      <button
        type="button"
        role="menuitem"
        onClick={onEdit}
        className="w-full px-4 py-3.5 text-left text-sm font-bold text-slate-100 transition hover:bg-white/[0.06]"
      >
        Edit post
      </button>
      <button
        type="button"
        role="menuitem"
        onClick={onDelete}
        className="w-full px-4 py-3.5 text-left text-sm font-bold text-[#FF4D5E] transition hover:bg-white/[0.06]"
      >
        Delete post
      </button>
    </>
  );

  if (isSheet) {
    return (
      <div className="fixed inset-0 z-[70]">
        <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden="true" />
        <div
          ref={menuRef}
          role="menu"
          aria-label="Post options"
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          className="absolute inset-x-0 bottom-0 rounded-t-3xl border-t border-white/[0.08] bg-[var(--ochi-surface)] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] shadow-2xl transition-transform duration-150"
        >
          <div className="mx-auto mt-2 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
          <div className="mt-1">{items}</div>
        </div>
      </div>
    );
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const menuWidth = 184;
  const menuHeight = 110;
  let top = anchor.bottom + 6;
  if (top + menuHeight > vh - 8) top = Math.max(8, anchor.top - menuHeight - 6);
  const left = Math.min(Math.max(8, anchor.left), Math.max(8, vw - menuWidth - 8));

  return (
    <div className="fixed inset-0 z-[70]">
      <div className="absolute inset-0" onClick={onClose} aria-hidden="true" />
      <div
        ref={menuRef}
        role="menu"
        aria-label="Post options"
        style={{ top, left, width: menuWidth }}
        className="absolute overflow-hidden rounded-2xl border border-white/[0.1] bg-[var(--ochi-surface)] py-1 shadow-2xl"
      >
        {items}
      </div>
    </div>
  );
}
