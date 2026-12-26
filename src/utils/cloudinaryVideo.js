const CLOUDINARY_HOST = 'res.cloudinary.com';
const VIDEO_TRANSFORMATION = 'f_mp4,vc_h264,w_720,c_limit,q_70';
const VIDEO_POSTER_TRANSFORMATION = 'so_0,f_jpg,w_320,c_limit';
const IMAGE_POSTER_TRANSFORMATION = 'f_jpg,w_320,c_limit';
const TRANSFORMATION_SEGMENT = /(?:^|,)(?:f_|q_|w_|h_|c_|br_|so_|vc_|g_|dpr_|ar_|x_|y_|z_|fl_|e_|ac_|du_|vs_|a_|r_)[^,]+/i;

const getCloudinaryAsset = (value, resourceType) => {
  try {
    const url = new URL(String(value || ''));
    if (url.hostname.toLowerCase() !== CLOUDINARY_HOST) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    const uploadIndex = segments.findIndex((segment, index) =>
      segment === 'upload' && segments[index - 1] === resourceType
    );
    if (uploadIndex < 1) return null;

    const assetSegments = segments.slice(uploadIndex + 1);
    const versionIndex = assetSegments.findIndex((segment) => /^v\d+$/.test(segment));
    if (versionIndex >= 0) {
      assetSegments.splice(0, versionIndex);
    } else {
      while (assetSegments.length && TRANSFORMATION_SEGMENT.test(assetSegments[0])) {
        assetSegments.shift();
      }
    }
    if (!assetSegments.length) return null;

    return {
      prefix: `${url.origin}/${segments.slice(0, uploadIndex + 1).join('/')}/`,
      assetPath: assetSegments.join('/'),
      suffix: `${url.search}${url.hash}`,
    };
  } catch {
    return null;
  }
};

const withoutMediaExtension = (assetPath) =>
  assetPath.replace(/\.(mp4|mov|webm|m4v|jpg|jpeg|png|webp)$/i, '');

export const getCloudinaryVideoUrl = (value) => {
  const raw = String(value || '');
  const asset = getCloudinaryAsset(raw, 'video');
  if (!asset) return raw;

  const deliveryMode = import.meta.env?.VITE_VIDEO_DELIVERY === 'plain' ? 'plain' : 'fixed';
  const transformation = deliveryMode === 'fixed' ? `${VIDEO_TRANSFORMATION}/` : '';
  return `${asset.prefix}${transformation}${asset.assetPath}${asset.suffix}`;
};

export const getCloudinaryPosterUrl = (value) => {
  const raw = String(value || '');
  const videoAsset = getCloudinaryAsset(raw, 'video');
  if (videoAsset) {
    return `${videoAsset.prefix}${VIDEO_POSTER_TRANSFORMATION}/${withoutMediaExtension(videoAsset.assetPath)}.jpg${videoAsset.suffix}`;
  }

  const imageAsset = getCloudinaryAsset(raw, 'image');
  if (imageAsset) {
    return `${imageAsset.prefix}${IMAGE_POSTER_TRANSFORMATION}/${withoutMediaExtension(imageAsset.assetPath)}.jpg${imageAsset.suffix}`;
  }
  return raw;
};
