import { useEffect, useRef, useState } from 'react';
import { getRoomInfo } from '../config/rooms';

const RoomGlyph = ({ room, className = 'h-8 w-8 rounded-full text-sm' }) => {
  if (room.avatar) {
    return <img src={room.avatar} alt="" className={`${className} object-cover ring-1 ring-white/15`} />;
  }
  return (
    <span className={`${className} flex items-center justify-center bg-[var(--ochi-accent-15)] text-base`} aria-hidden="true">
      {room.emoji || room.label?.charAt(0)?.toUpperCase() || 'R'}
    </span>
  );
};

export default function RoomInfoButton({ roomKey, roomLabel, className = '' }) {
  const room = getRoomInfo(roomKey, roomLabel);
  const [open, setOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [anchorRect, setAnchorRect] = useState(null);
  const buttonRef = useRef(null);
  const sheetRef = useRef(null);
  const touchStartY = useRef(null);
  const isDesktop = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

  const show = () => {
    const rect = buttonRef.current?.getBoundingClientRect?.();
    setAnchorRect(rect || null);
    setOpen(true);
  };
  const hide = () => { setOpen(false); setPinned(false); };

  // Desktop: hovering the button or the popover keeps it open; leaving both closes it
  // (unless it was pinned open by a click). The popover is a DOM child of this wrapper,
  // so hover carries across the gap between button and panel.
  const handleHoverEnter = () => { if (isDesktop() && !pinned) show(); };
  const handleHoverLeave = () => { if (isDesktop() && !pinned) hide(); };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => { if (event.key === 'Escape') hide(); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const onTouchStart = (event) => { touchStartY.current = event.touches?.[0]?.clientY ?? null; };
  const onTouchEnd = (event) => {
    const start = touchStartY.current;
    touchStartY.current = null;
    const end = event.changedTouches?.[0]?.clientY;
    if (start != null && end != null && end - start > 60) hide();
  };

  const desktop = isDesktop();
  const panel = open ? (
    <>
      {!desktop ? (
        <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-[2px]" onClick={(event) => { event.stopPropagation(); hide(); }} aria-hidden="true" />
      ) : null}
      {desktop && anchorRect ? (
        <div
          role="dialog"
          aria-label={`About ${room.label}`}
          onClick={(event) => event.stopPropagation()}
          className="fixed z-[71] w-72 rounded-2xl border border-white/10 bg-[var(--ochi-surface-raised)] p-4 shadow-2xl"
          style={{ top: Math.min(anchorRect.bottom + 8, window.innerHeight - 260), right: Math.max(8, window.innerWidth - anchorRect.right) }}
        >
          <PanelContent room={room} onClose={hide} />
        </div>
      ) : (
        <div
          ref={sheetRef}
          role="dialog"
          aria-modal="true"
          aria-label={`About ${room.label}`}
          onClick={(event) => event.stopPropagation()}
          className="fixed inset-x-0 bottom-0 z-[71] rounded-t-[20px] border-t border-white/10 bg-[var(--ochi-surface-raised)] px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-2 shadow-2xl"
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
          <PanelContent room={room} onClose={hide} />
        </div>
      )}
    </>
  ) : null;

  return (
    <span className={`relative inline-flex ${className}`} onMouseEnter={handleHoverEnter} onMouseLeave={handleHoverLeave}>
      <button
        ref={buttonRef}
        type="button"
        aria-label={`About ${room.label}`}
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          event.preventDefault();
          if (open && pinned) hide();
          else { setPinned(true); show(); }
        }}
        onKeyDown={(event) => event.stopPropagation()}
        className="inline-flex h-11 w-11 items-center justify-center text-[var(--info-icon-color)] transition hover:text-[var(--info-icon-hover)] active:text-[var(--info-icon-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40"
      >
        <span className="pointer-events-none flex h-5 w-5 items-center justify-center rounded-full border-[1.5px] border-current">
          <span className="font-serif text-[11px] font-bold italic leading-none">i</span>
        </span>
      </button>
      {panel}
    </span>
  );
}

function PanelContent({ room, onClose }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <RoomGlyph room={room} className="h-8 w-8 rounded-full text-sm" />
          <h3 className="truncate text-base font-black text-white">About {room.label}</h3>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/[0.06] hover:text-white">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="h-4 w-4"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
      </div>
      {room.rules?.length ? (
        <ul className="mt-4 space-y-2.5">
          {room.rules.map((rule) => (
            <li key={rule} className="flex items-start gap-2.5 text-[15px] leading-6 text-slate-200">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ochi-accent-light)]" aria-hidden="true" />
              <span>{rule}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <button
        type="button"
        onClick={onClose}
        className="mt-5 w-full rounded-full bg-[var(--ochi-accent)] py-2.5 text-sm font-bold text-white transition hover:brightness-110"
      >
        Got it
      </button>
    </div>
  );
}
