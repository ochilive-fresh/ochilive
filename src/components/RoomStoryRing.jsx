export default function RoomStoryRing({ available, watched, onOpen, ariaLabel, ringClassName = 'rounded-full', gapClassName = 'bg-black', children }) {
  if (!available) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation();
        onOpen?.();
      }}
      aria-label={ariaLabel}
      className={`block shrink-0 p-[3px] transition ${watched ? 'bg-slate-600' : 'bg-gradient-to-tr from-[var(--ochi-accent)] via-[var(--ochi-accent-light)] to-[var(--ochi-accent)]'} ${ringClassName}`}
    >
      <span className={`block p-[2px] ${gapClassName} ${ringClassName}`}>{children}</span>
    </button>
  );
}
