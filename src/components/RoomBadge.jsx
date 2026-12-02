import RoomStoryRing from './RoomStoryRing';

const ROOM_META = {
  'dark-humor': { label: 'Dark Humor', avatar: '/room-assets/dark-humor.jpeg' },
  jokes: { label: 'Jokes', avatar: '/room-assets/jokes.jpeg' },
};

export default function RoomBadge({ roomKey, story, onOpenStory }) {
  const meta = ROOM_META[roomKey] || { label: String(roomKey || 'Room').replace(/-/g, ' '), avatar: null };
  const icon = meta.avatar
    ? <img src={meta.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
    : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--ochi-accent-15)] text-sm font-black text-[var(--ochi-accent-light)]">{meta.label.charAt(0).toUpperCase()}</span>;

  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <RoomStoryRing
        available={story?.available}
        watched={story?.watched}
        onOpen={onOpenStory}
        ariaLabel={`Watch ${meta.label} top 20 story`}
      >
        {icon}
      </RoomStoryRing>
      <span className="truncate text-sm font-bold text-white sm:text-base">{meta.label}</span>
    </span>
  );
}
