import { useNavigate } from 'react-router-dom';
import TileMedia from '../media/TileMedia';
import { isVideoUrl } from '../../utils/media';

const compactCount = (value) => {
  const count = Number(value || 0);
  if (!count) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count);
};

function ContentTile({ item }) {
  const navigate = useNavigate();
  const isVideo = item.type === 'video' || isVideoUrl(item.mediaUrl || item.thumbnailUrl || '');
  const views = compactCount(item.views);
  const openPost = () => {
    if (item.id) navigate(`/video/${encodeURIComponent(item.id)}`);
  };

  return (
    <button
      type="button"
      onClick={openPost}
      disabled={!item.id}
      aria-label={item.id ? `Open post: ${item.title || 'profile post'}` : undefined}
      className="relative block aspect-[3/4] w-full overflow-hidden bg-[#141519] text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--ochi-accent)]"
    >
      <TileMedia item={item} isVideo={isVideo} />
      {views ? (
        <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-5 text-[13px] font-bold text-white [text-shadow:0_1px_3px_rgba(0,0,0,0.9)]">
          {isVideo ? <span aria-hidden="true">▷</span> : null}
          {views}
        </span>
      ) : null}
    </button>
  );
}

function ContentGrid({ items = [] }) {
  const safeItems = Array.isArray(items) ? items : [];
  if (!safeItems.length) {
    return (
      <div className="py-14 text-center">
        <p className="text-sm font-medium text-slate-300">No posts yet</p>
      </div>
    );
  }

  return (
    <div className="-mx-4 mt-3 grid grid-cols-3 gap-[var(--grid-gap)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:-mx-8 lg:-mx-10" role="tabpanel">
      {safeItems.map((item) => (
        <ContentTile key={item.id} item={item} />
      ))}
    </div>
  );
}

export default ContentGrid;
