function StatsBar({ stats, onSelect }) {
  const items = [
    { label: 'Posts', value: stats.posts?.toLocaleString() || '0', key: 'posts' },
    { label: 'Followers', value: stats.followers?.toLocaleString() || '0', key: 'followers' },
    { label: 'Following', value: stats.following?.toLocaleString() || '0', key: 'following' },
  ];

  return (
    <div className="grid grid-cols-3">
      {items.map((item, index) => (
        <button
          key={item.label}
          type="button"
          onClick={() => onSelect?.(item.key)}
          className={`flex min-h-11 flex-col items-center justify-center gap-0.5 px-2 text-center transition-colors hover:text-[var(--ochi-accent-light)] focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-40)] ${index > 0 ? 'border-l border-white/[0.08]' : ''}`}
        >
          <span className="text-[22px] font-black leading-6 tabular-nums text-white">{item.value}</span>
          <span className="text-[12px] font-medium leading-4 text-slate-400">{item.label}</span>
        </button>
      ))}
    </div>
  );
}

export default StatsBar;
