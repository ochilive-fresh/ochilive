import { useNavigate } from 'react-router-dom';
import { getCloudinaryPosterUrl, getCloudinaryVideoUrl } from '../../utils/cloudinaryVideo';

const isVideoUrl = (url) => {
  const value = String(url || '').toLowerCase();
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(value)) return true;
  if (value.includes('/video/')) return !/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/.test(value);
  return value.startsWith('blob:');
};

const compactCount = (value) => {
  const count = Number(value || 0);
  if (!count) return '';
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(count);
};

const tileText = (item) => {
  const source = String(item.description || item.title || item.text || '').trim();
  const words = source.split(/\s+/).filter(Boolean).slice(0, 10).join(' ');
  return words || 'Ochi post';
};

function ContentTile({ item }) {
  const navigate = useNavigate();
  const mediaUrl = item.mediaUrl || item.thumbnailUrl || '';
  const isVideo = item.type === 'video' || isVideoUrl(mediaUrl);
  let thumbnail = String(item.thumbnailUrl || '');
  if (isVideoUrl(thumbnail)) thumbnail = '';
  if (!thumbnail && !isVideo) thumbnail = mediaUrl;
  if (thumbnail) thumbnail = getCloudinaryPosterUrl(thumbnail);
  const hasMedia = Boolean(thumbnail);
  const showVideoFrame = isVideo && !hasMedia && Boolean(mediaUrl);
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
      {hasMedia ? (
        <img src={thumbnail} alt={item.title || 'post media'} loading="lazy" className="h-full w-full object-cover" />
      ) : showVideoFrame ? (
        <video src={getCloudinaryVideoUrl(mediaUrl)} poster={getCloudinaryPosterUrl(mediaUrl)} muted playsInline preload="metadata" className="h-full w-full object-cover" aria-hidden="true" />
      ) : (
        <span className="flex h-full w-full items-center justify-center px-3 text-center text-[13px] font-semibold leading-5 text-slate-300">
          {tileText(item)}
        </span>
      )}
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
