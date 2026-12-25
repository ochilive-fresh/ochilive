// Display-time optimization for Cloudinary VIDEO URLs.
//
// Every Cloudinary video URL gets rewritten to the canonical optimized
// delivery transformation — f_auto (best codec per browser), q_auto:eco
// (aggressive quality), width-capped — at render time only. Database records
// are never touched, and non-Cloudinary URLs pass through unchanged.
//
// `width` is 720 normally and 480 on constrained connections (lower quality
// on slow links where the browser can tell).

const CLOUDINARY_VIDEO_URL = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/video\/upload\/(.*)$/;
// Cloudinary puts zero or more transformation segments before the versioned
// asset path: upload/<t1>/<t2>/.../v<digits>/<public_id>.<ext>?query
// Transformations never contain a bare "v<digits>/" segment, so the first
// one marks the boundary.
const VERSION_BOUNDARY = /^(?:(.*?)\/)?(v\d+\/.*)$/;

export const getOptimizedVideoUrl = (url, { width = 720 } = {}) => {
  const raw = String(url || '');
  const match = raw.match(CLOUDINARY_VIDEO_URL);
  if (!match) return raw;

  const [, cloudName, rest] = match;
  const boundary = rest.match(VERSION_BOUNDARY);
  if (!boundary) return raw; // unversioned or unexpected shape — leave as-is
  const assetPath = boundary[2]; // v<digits>/<public_id>.<ext>?query

  const w = width === 480 ? 480 : 720;
  return `https://res.cloudinary.com/${cloudName}/video/upload/c_limit,w_${w}/q_auto:eco/f_auto/${assetPath}`;
};

const CLOUDINARY_IMAGE_URL = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(.*)$/;

// Same idea for images: avatars and other small UI images are stored at
// 1080px but render at ~32-200px. Rewrites Cloudinary image URLs to a
// width-appropriate q_auto:eco/f_auto variant at display time only.
export const getOptimizedImageUrl = (url, { width = 200 } = {}) => {
  const raw = String(url || '');
  const match = raw.match(CLOUDINARY_IMAGE_URL);
  if (!match) return raw;

  const [, cloudName, rest] = match;
  const boundary = rest.match(VERSION_BOUNDARY);
  if (!boundary) return raw;
  const assetPath = boundary[2];

  const w = [128, 200, 400, 480, 720, 1080].includes(width) ? width : 200;
  return `https://res.cloudinary.com/${cloudName}/image/upload/c_limit,w_${w}/q_auto:eco/f_auto/${assetPath}`;
};
