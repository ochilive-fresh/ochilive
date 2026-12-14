import { Fragment } from 'react';

const formatCompact = (value) => {
  const num = Number(value) || 0;
  if (num >= 1000) {
    const compact = (num / 1000).toFixed(1).replace(/\.0$/, '');
    return `${compact}K`;
  }
  return num.toLocaleString();
};

function StatsBar({ stats, onSelect }) {
  const items = [
    { label: 'Posts', value: formatCompact(stats.posts), key: 'posts' },
    { label: 'Followers', value: formatCompact(stats.followers), key: 'followers' },
    { label: 'Following', value: formatCompact(stats.following), key: 'following' },
  ];

  return (
    <div className="flex items-stretch justify-start">
      {items.map((item, index) => (
        <Fragment key={item.label}>
          {index > 0 ? (
            <span aria-hidden="true" className="mx-1 h-8 w-px shrink-0 self-center bg-white/[0.18]" />
          ) : null}
          <button
            type="button"
            onClick={() => onSelect?.(item.key)}
            className={`flex min-h-11 flex-col items-center justify-center gap-0.5 py-1 text-center whitespace-nowrap transition-colors hover:text-[var(--ochi-accent-light)] focus-visible:rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ochi-accent-40)] ${index === 0 ? 'pl-0 pr-[18px]' : 'px-[18px]'}`}
          >
            <span className="text-[22px] font-black leading-6 tabular-nums text-white">{item.value}</span>
            <span className="text-[14px] font-medium leading-4 text-slate-400">{item.label}</span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}

export default StatsBar;
