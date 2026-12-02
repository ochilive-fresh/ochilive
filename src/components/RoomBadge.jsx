const ROOM_META = {
  'dark-humor': { label: 'Dark Humor', avatar: '/room-assets/dark-humor.jpeg' },
  jokes: { label: 'Jokes', avatar: '/room-assets/jokes.jpeg' },
};

export default function RoomBadge({ roomKey, story, onOpenStory }) {
  const meta = ROOM_META[roomKey] || { label: String(roomKey || 'Room').replace(/-/g, ' '), avatar: null };
  const icon = meta.avatar
    ? <img src={meta.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
    : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">{meta.label.charAt(0).toUpperCase()}</span>;

  const ringedIcon = story?.available ? (
    <button
      type="button"
      onClick={onOpenStory}
      aria-label={`Watch ${meta.label} top 20 story`}
      className={`block rounded-full p-[3px] transition ${story.watched ? 'bg-slate-600' : 'bg-gradient-to-tr from-violet-500 via-fuchsia-500 to-emerald-400'}`}
    >
      <span className="block rounded-full bg-black p-[2px]">{icon}</span>
    </button>
  ) : icon;

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {ringedIcon}
      <span className="truncate text-sm font-bold text-white sm:text-base">{meta.label}</span>
    </span>
  );
}
