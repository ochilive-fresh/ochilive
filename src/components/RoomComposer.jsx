import { useEffect, useRef } from 'react';

const CameraIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
    <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
    <circle cx="12" cy="13" r="4" />
  </svg>
);

const SendIcon = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
    <path d="M22 2 11 13" />
    <path d="M22 2 15 22l-4-9-9-4 20-7Z" />
  </svg>
);

export default function RoomComposer({ placeholder, accept, posting = false, canPost = false, text, onTextChange, media, onRemoveMedia, onFileChange, onSubmit }) {
  const fileRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [text]);

  useEffect(() => {
    if (!media && fileRef.current) fileRef.current.value = '';
  }, [media]);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:bottom-6 lg:left-64 lg:pb-0">
      <div className="pointer-events-auto mx-auto w-full max-w-[720px]">
        {media?.preview ? (
          <div className="mb-2 flex justify-end">
            <div className="relative h-16 w-16 overflow-hidden rounded-xl border border-white/10 bg-black">
              {media.mediaType === 'video'
                ? <video src={media.preview} muted playsInline className="h-full w-full object-cover" />
                : <img src={media.preview} alt="Selected media" className="h-full w-full object-cover" />}
              <button
                type="button"
                onClick={onRemoveMedia}
                aria-label="Remove selected media"
                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/80 text-[11px] font-bold text-white"
              >
                ×
              </button>
            </div>
          </div>
        ) : null}

        <input ref={fileRef} type="file" accept={accept} onChange={onFileChange} className="hidden" />

        <div className="flex items-end gap-2.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            aria-label="Add photo or video"
            className="flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full bg-[#3a3a3a] text-white transition hover:bg-[#454545] active:scale-95"
          >
            <CameraIcon />
          </button>

          <div className="min-w-0 flex-1 rounded-full bg-[#3a3a3a] px-4 transition-colors focus-within:bg-[#404040]">
            <textarea
              ref={inputRef}
              value={text}
              onChange={(event) => onTextChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  if (canPost) onSubmit();
                }
              }}
              maxLength={500}
              rows={1}
              placeholder={placeholder}
              className="block min-h-[50px] max-h-28 w-full resize-none overflow-y-auto bg-transparent py-3 text-[15px] font-medium leading-6 text-white outline-none placeholder:text-slate-400"
            />
          </div>

          <button
            type="button"
            onClick={onSubmit}
            disabled={!canPost}
            aria-label={posting ? 'Posting' : 'Post'}
            className={`flex h-[52px] w-[52px] shrink-0 items-center justify-center rounded-full transition active:scale-95 ${
              canPost ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)] opacity-40'
            } disabled:cursor-not-allowed`}
          >
            {posting ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden="true" />
            ) : (
              <SendIcon />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
