const ROOM_META = {
  'dark-humor': { label: 'Dark Humor', avatar: '/room-assets/dark-humor.jpeg' },
  jokes: { label: 'Jokes', avatar: '/room-assets/jokes.jpeg' },
};

export default function RoomBadge({ roomKey }) {
  const meta = ROOM_META[roomKey] || { label: String(roomKey || 'Room').replace(/-/g, ' '), avatar: null };
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      {meta.avatar
        ? <img src={meta.avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover ring-1 ring-white/15" />
        : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">{meta.label.charAt(0).toUpperCase()}</span>}
      <span className="truncate text-sm font-bold text-white sm:text-base">{meta.label}</span>
    </span>
  );
}
