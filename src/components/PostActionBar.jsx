const formatActionCount = (value) => {
  const count = Number(value);
  return new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(Number.isFinite(count) ? count : 0);
};

export const PostActionIcon = ({ type, active = false }) => {
  const common = 'h-[26px] w-[26px]';
  if (type === 'like') {
    return <svg viewBox="0 0 24 24" className={common} fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z" /></svg>;
  }
  if (type === 'comment') {
    return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.25 11.5a8.25 8.25 0 0 1-8.25 8.25 8.2 8.2 0 0 1-3.82-.94L3 20.25l1.44-4.32A8.2 8.2 0 0 1 3.75 12a8.25 8.25 0 1 1 16.5-.5Z" /><path d="M8 12h.01M12 12h.01M16 12h.01" /></svg>;
  }
  if (type === 'save') {
    return <svg viewBox="0 0 24 24" className={common} fill={active ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6.75 4.5A2.25 2.25 0 0 1 9 2.25h6a2.25 2.25 0 0 1 2.25 2.25v16.75L12 17.5l-5.25 3.75V4.5Z" /></svg>;
  }
  if (type === 'share') {
    return <svg viewBox="0 0 24 24" className={common} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 2 15 22l-4-9-9-4 20-7Z" /><path d="M22 2 11 13" /></svg>;
  }
  return null;
};

const ActionButton = ({ onClick, disabled = false, label, pressed, children }) => (
  <button
    type="button"
    onClick={(event) => {
      event.stopPropagation();
      onClick?.(event);
    }}
    disabled={disabled}
    aria-label={label}
    aria-pressed={pressed}
    className="relative flex h-9 min-w-9 items-center justify-center gap-1 rounded-full px-1 transition hover:bg-white/[0.12] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:opacity-60 before:absolute before:-inset-x-0.5 before:-inset-y-1 before:content-['']"
  >
    {children}
  </button>
);

const ActionCount = ({ value }) => (
  <span className="whitespace-nowrap text-xs font-semibold tabular-nums text-white/90">{formatActionCount(value)}</span>
);

export default function PostActionBar({ video, likePending = false, likePop = false, onLike, onComment, onShare, onSave, showSave = true }) {
  return (
    <div className="pointer-events-auto absolute bottom-4 right-3 z-20 inline-flex w-fit items-center gap-[var(--action-gap)] rounded-full border border-white/10 bg-black/55 px-3.5 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.4)] backdrop-blur-md">
      {showSave ? (
        <ActionButton onClick={onSave} label={video?.saved ? 'Remove from saved' : 'Save post'} pressed={Boolean(video?.saved)}>
          <span className="text-white">
            <PostActionIcon type="save" active={Boolean(video?.saved)} />
          </span>
        </ActionButton>
      ) : null}
      <ActionButton onClick={onShare} label="Send or share post">
        <ActionCount value={video?.shares || video?.shareCount} />
        <PostActionIcon type="share" />
      </ActionButton>
      <ActionButton onClick={onComment} label="Comment on post">
        <ActionCount value={video?.comments} />
        <PostActionIcon type="comment" />
      </ActionButton>
      <ActionButton onClick={onLike} disabled={likePending} label={video?.liked ? 'Unlike post' : 'Like post'} pressed={Boolean(video?.liked)}>
        <ActionCount value={video?.likes} />
        <span className={`inline-flex ${video?.liked ? 'text-[#FF3040]' : 'text-white'} ${likePop ? 'like-pop' : ''}`}>
          <PostActionIcon type="like" active={Boolean(video?.liked)} />
        </span>
      </ActionButton>
    </div>
  );
}
