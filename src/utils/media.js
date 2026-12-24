export const isVideoUrl = (url) => {
  const value = String(url || '').toLowerCase();
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/.test(value)) return true;
  if (value.includes('/video/')) return !/\.(jpe?g|png|webp|gif|avif)(\?|#|$)/.test(value);
  return value.startsWith('blob:');
};
