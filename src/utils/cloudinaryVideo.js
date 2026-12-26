const CLOUDINARY_VIDEO_URL = /^(https:\/\/res\.cloudinary\.com\/[^/]+\/video\/upload\/)(.*)$/;

const splitCloudinaryVideoUrl = (url) => {
  const raw = String(url || '');
  const match = raw.match(CLOUDINARY_VIDEO_URL);
  if (!match) return null;

  const [, prefix, rest] = match;
  const segments = rest.split('/');
  const versionIndex = segments.findIndex((segment) => /^v\d+$/.test(segment));
  if (versionIndex < 0) return null;
  return { prefix, assetPath: segments.slice(versionIndex).join('/') };
};

export const getOptimizedVideoUrl = (url) => {
  const raw = String(url || '');
  const asset = splitCloudinaryVideoUrl(raw);
  return asset ? `${asset.prefix}f_auto,q_auto:eco,c_limit,w_540,br_600k/${asset.assetPath}` : raw;
};

export const getUntransformedVideoUrl = (url) => {
  const raw = String(url || '');
  const asset = splitCloudinaryVideoUrl(raw);
  return asset ? `${asset.prefix}${asset.assetPath}` : raw;
};

export const getFeedVideoPosterUrl = (url) => {
  const asset = splitCloudinaryVideoUrl(url);
  if (!asset) return null;
  const publicId = asset.assetPath
    .split('?')[0]
    .replace(/\.(mp4|mov|webm|m4v)$/i, '');
  return `${asset.prefix}so_0,f_jpg,q_auto:eco,c_limit,w_480/${publicId}.jpg`;
};
