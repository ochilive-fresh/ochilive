import axios from 'axios';
import { getStoredSession, persistSession, clearSession } from '../utils/session';
import { API_ROOT } from '../config/api';
import { adaptiveTimeoutMs, isRetryableRequestError, markNetworkActivity, sleep, RETRY_DELAYS_MS } from './retry';
import { getPendingRequestKey, getPendingRequest, setPendingRequest } from '../utils/pendingRequests';

const api = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

const videoApi = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});


const authInterceptor = (config) => {
  const { token, user } = getStoredSession();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (user?.id) config.headers['X-Ochi-User-ID'] = user.id;
  if (user?.email) config.headers['X-Ochi-User-Email'] = user.email;
  return config;
};

api.interceptors.request.use(authInterceptor);
videoApi.interceptors.request.use(authInterceptor);

// First request after a long idle may be waking a sleeping backend — allow
// up to 60s; everything else gets ~15s before we back off and retry.
const adaptiveTimeoutInterceptor = (config) => {
  config.timeout = adaptiveTimeoutMs(config.timeout || 15000);
  return config;
};

api.interceptors.request.use(adaptiveTimeoutInterceptor);
videoApi.interceptors.request.use(adaptiveTimeoutInterceptor);

// Retry failed idempotent requests with backoff (2s, 4s, 8s, 16s).
const retryWithBackoff = (instance) => async (error) => {
  const config = error?.config;
  if (!config) return Promise.reject(error);
  const method = String(config.method || 'get').toLowerCase();
  config.__retryCount = (config.__retryCount || 0) + 1;
  const maxRetries = RETRY_DELAYS_MS.length;
  if ((method !== 'get' && method !== 'head') || config.__retryCount > maxRetries || !isRetryableRequestError(error)) {
    return Promise.reject(error);
  }
  await sleep(RETRY_DELAYS_MS[Math.min(config.__retryCount - 1, RETRY_DELAYS_MS.length - 1)]);
  return instance.request(config);
};

api.interceptors.response.use((response) => { markNetworkActivity(); return response; }, retryWithBackoff(api));
videoApi.interceptors.response.use((response) => { markNetworkActivity(); return response; }, retryWithBackoff(videoApi));

const handleAuthFailure = (error) => {
  if (error?.response?.status === 401 && error?.response?.data?.code === 'SESSION_ACCOUNT_NOT_FOUND') {
    clearSession();
    if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
      window.location.assign('/login?reason=session-expired');
    }
  }
  return Promise.reject(error);
};

api.interceptors.response.use((response) => response, handleAuthFailure);
videoApi.interceptors.response.use((response) => response, handleAuthFailure);

export const getDashboardSummary = async () => {
  const { data } = await api.get('/dashboard/summary');
  return data;
};

export const getVideoFeed = async (mode = 'for_you', before) => {
  const { data } = await videoApi.get('/videos/', { params: { mode, ...(before ? { before } : {}) } });
  return data;
};

export const getVideoFeedPage = async (mode = 'for_you', cursor = null, { limit, signal } = {}) => {
  const params = { mode, ...(cursor ? { cursor: JSON.stringify(cursor) } : {}), ...(limit ? { limit } : {}) };
  // Requests carrying an AbortSignal must not share the pending cache: the
  // cached promise belongs to the first caller's controller, so if that caller
  // unmounts/aborts (e.g. React StrictMode's dev double-mount), every sharer
  // gets a rejected promise and the feed silently stays empty.
  if (signal) {
    const { data } = await videoApi.get('/videos/', { params, signal });
    return data;
  }
  const key = getPendingRequestKey('/videos/', 'GET', params);
  const existing = getPendingRequest(key);
  if (existing) return existing;
  const promise = videoApi.get('/videos/', { params }).then(({ data }) => data);
  setPendingRequest(key, promise);
  return promise;
};

export const getVideoById = async (id, { signal } = {}) => {
  const { data } = await videoApi.get(`/videos/${encodeURIComponent(id)}`, { signal });
  return data;
};

export const incrementView = async (id) => {
  const { data } = await videoApi.post(`/videos/${id}/view`);
  return data;
};

export const markVideoWatched = async (id, completed = false) => {
  const { data } = await videoApi.post(`/videos/${encodeURIComponent(id)}/watch`, { completed });
  return data;
};

export const recordSeenPosts = async (postIds) => {
  const { data } = await videoApi.post('/videos/seen', { postIds });
  return data;
};

export const deleteVideoPost = async (id) => {
  const { data } = await videoApi.delete(`/videos/${encodeURIComponent(id)}`);
  return data;
};

export const updateVideoPost = async (id, caption) => {
  const { data } = await videoApi.patch(`/videos/${encodeURIComponent(id)}`, { caption });
  return data;
};

export const likeVideo = async (id) => {
  const { data } = await videoApi.post(`/videos/${id}/like`);
  return data;
};

export const commentOnVideo = async (id, comment, parentCommentId = null) => {
  const { data } = await videoApi.post(`/videos/${id}/comments`, { comment, parentCommentId });
  return data;
};

export const toggleSaveVideo = async (id) => {
  const { data } = await videoApi.post(`/videos/${id}/save`);
  return data;
};

export const getSavedVideos = async () => {
  const { data } = await videoApi.get('/videos/saved');
  return data;
};

export const uploadVideoPost = async (payload) => {
  const { data } = await videoApi.post('/videos/upload', payload);
  return data;
};

// Upload ceiling: generous on purpose — a video must never be rejected just
// because it could not be squeezed small. Viewer-side data saving is a goal,
// not a gate.
const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
// Videos at or under this size in a browser-playable container upload as-is;
// re-encoding them would only add minutes of "Preparing" for no benefit.
const PASS_THROUGH_MAX_BYTES = 25 * 1024 * 1024;
const COMPRESS_MAX_DIM = 720;
const COMPRESS_VIDEO_BPS = 1_200_000;
const COMPRESS_AUDIO_BPS = 128_000;
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v', '3gp'];
const IMAGE_MIME_BY_EXT = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif' };
const VIDEO_MIME_BY_EXT = { mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v', '3gp': 'video/3gpp' };

const rawUploadMime = (file) => {
  const mime = String(file?.type || '').split(';')[0].trim().toLowerCase();
  return (!mime || mime === 'application/octet-stream' || mime === 'binary/octet-stream') ? '' : mime;
};

const fileExtension = (file) => String(file?.name || '').split('.').pop()?.toLowerCase() || '';

const detectUploadResourceType = (file) => {
  const mime = rawUploadMime(file);
  const ext = fileExtension(file);
  return mime.startsWith('video/') || (!mime && VIDEO_EXTENSIONS.includes(ext)) ? 'video' : 'image';
};

const resolveUploadMime = (file, resourceType) => {
  const mime = rawUploadMime(file);
  if (mime) return mime;
  const ext = fileExtension(file);
  const byExt = resourceType === 'video' ? VIDEO_MIME_BY_EXT : IMAGE_MIME_BY_EXT;
  return byExt[ext] || (resourceType === 'video' ? 'video/mp4' : 'image/jpeg');
};

const putToR2 = async (upload, body, onUploadProgress) => {
  await axios.put(upload.uploadUrl, body, {
    headers: {
      'Content-Type': upload.contentType,
      'Cache-Control': 'public, max-age=31536000, immutable',
    },
    onUploadProgress,
    // Never hang forever: compressed uploads are small, so 3 minutes is
    // generous even on a poor connection. A stall surfaces as a normal
    // retryable network error instead of an infinite "retrying" state.
    timeout: 180000,
    maxBodyLength: Infinity,
    maxContentLength: Infinity,
  });
};

const r2Sign = async (payload) => {
  const { data } = await api.post('/uploads/r2/sign', payload);
  const upload = data?.upload;
  if (!upload?.uploadUrl || !upload?.key) throw new Error('Upload could not be prepared.');
  return upload;
};

// Uploads fail for very different reasons — tag them so the UI can show the
// real cause instead of a generic "connection dropped" for everything.
const uploadError = (code, userMessage, { retryable = false } = {}) => {
  const error = new Error(userMessage);
  error.uploadCode = code;
  error.userMessage = userMessage;
  error.retryable = retryable;
  return error;
};

// Normalize axios/network failures into classified upload errors so callers
// can retry only what is actually retryable and show the real reason.
const asUploadError = (error) => {
  if (error?.uploadCode) return error;
  const status = error?.response?.status;
  if (status) {
    const serverMessage = error.response?.data?.message;
    return uploadError(
      status >= 500 ? 'server' : 'rejected',
      serverMessage || `Upload failed (error ${status}). Please try again.`,
      { retryable: status >= 500 },
    );
  }
  return uploadError('network', 'Connection lost during upload. Check your connection and try again.', { retryable: true });
};

const waitEvent = (target, eventName, timeoutMs = 20000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${eventName}.`)), timeoutMs);
  target.addEventListener(eventName, () => { clearTimeout(timer); resolve(); }, { once: true });
  target.addEventListener('error', () => { clearTimeout(timer); reject(new Error('Media decode failed.')); }, { once: true });
});

// Re-encodes large videos in-browser to a 720p-class MP4 via canvas +
// MediaRecorder. Best-effort: returns the original file whenever the browser
// lacks MP4 MediaRecorder support or any step fails, so uploads never break.
const compressVideoFile = async (file) => {
  if (!(file instanceof File)) return file;
  const mimeType = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4']
    .find((candidate) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(candidate));
  if (!mimeType) return file;

  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.src = url;
    await waitEvent(video, 'loadedmetadata');
    const duration = video.duration;
    if (!Number.isFinite(duration) || duration <= 0 || duration > 600) return file;
    if (file.size <= 3 * 1024 * 1024 && Math.max(video.videoWidth, video.videoHeight) <= COMPRESS_MAX_DIM) return file;

    const scale = Math.min(1, COMPRESS_MAX_DIM / Math.max(video.videoWidth || 1, video.videoHeight || 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(2, Math.round((video.videoWidth || 640) * scale / 2) * 2);
    canvas.height = Math.max(2, Math.round((video.videoHeight || 360) * scale / 2) * 2);
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    const canvasStream = canvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];

    // Keep the original audio: decode the file and route it into the recording.
    // If audio can't be decoded we abort entirely — a silent compressed video
    // is worse than an uncompressed one with sound.
    let audioContext = null;
    let audioSource = null;
    try {
      const arrayBuffer = await file.arrayBuffer();
      audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const audioBuffer = await audioContext.decodeAudioData(arrayBuffer);
      audioSource = audioContext.createBufferSource();
      audioSource.buffer = audioBuffer;
      const destination = audioContext.createMediaStreamDestination();
      audioSource.connect(destination);
      tracks.push(...destination.stream.getAudioTracks());
    } catch {
      if (audioContext) { try { await audioContext.close(); } catch { /* noop */ } }
      URL.revokeObjectURL(url);
      return file;
    }

    const stream = new MediaStream(tracks);
    const recorder = new MediaRecorder(stream, {
      mimeType,
      videoBitsPerSecond: COMPRESS_VIDEO_BPS,
      audioBitsPerSecond: COMPRESS_AUDIO_BPS,
    });
    const chunks = [];
    recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
    const stopped = new Promise((resolve) => { recorder.onstop = resolve; });

    const draw = () => {
      if (video.ended) return;
      try { ctx.drawImage(video, 0, 0, canvas.width, canvas.height); } catch { /* frame not ready */ }
      requestAnimationFrame(draw);
    };

    // Compression runs at real-time speed, so cap it: if the recording stalls
    // (background tab, decoder hang) bail out instead of hanging forever.
    const capMs = Math.min(Math.max(duration * 1500 + 45000, 90000), 8 * 60 * 1000);
    let played = false;
    video.addEventListener('playing', () => { played = true; }, { once: true });

    recorder.start(1000);
    video.onended = () => {
      setTimeout(() => { try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* noop */ } }, 250);
    };
    try { audioSource?.start(0); } catch { /* noop */ }
    video.play().catch(() => { try { recorder.stop(); } catch { /* noop */ } });
    draw();
    let timedOut = false;
    let capTimer = null;
    try {
      await Promise.race([
        stopped,
        new Promise((resolve) => { capTimer = setTimeout(() => { timedOut = true; resolve(); }, capMs); }),
      ]);
    } finally {
      if (capTimer) clearTimeout(capTimer);
    }
    if (timedOut) { try { if (recorder.state !== 'inactive') recorder.stop(); } catch { /* noop */ } }

    const blob = new Blob(chunks, { type: mimeType.split(';')[0] });
    if (audioContext) { try { await audioContext.close(); } catch { /* noop */ } }
    URL.revokeObjectURL(url);

    // Guard against uploading a broken file: if playback never started or the
    // recorder produced a stub, keep the original and let the caller decide.
    const minBlobBytes = Math.max(32768, Math.round(duration * 8000));
    if (!played || timedOut || blob.size < minBlobBytes || blob.size >= file.size * 0.95) return file;
    const ext = mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
    const baseName = String(file.name || 'video').replace(/\.[a-z0-9]+$/i, '');
    return new File([blob], `${baseName}.${ext}`, { type: mimeType.split(';')[0] });
  } catch {
    try { URL.revokeObjectURL(url); } catch { /* noop */ }
    return file;
  }
};

const PLAYABLE_VIDEO_EXTENSIONS = new Set(['mp4', 'm4v', 'webm']);
// Picked files up to this size enter the normal flow; anything bigger is
// rejected before processing starts.
const PICK_MAX_BYTES = 300 * 1024 * 1024;
const MAX_VIDEO_SECONDS = 120;

const isPlayableContainer = (file) => {
  const mime = String(file?.type || '').split(';')[0].trim().toLowerCase();
  if (mime === 'video/mp4' || mime === 'video/webm') return true;
  const ext = String(file?.name || '').split('.').pop()?.toLowerCase() || '';
  return PLAYABLE_VIDEO_EXTENSIONS.has(ext);
};

const probeVideoDuration = (file) => Promise.race([
  probeVideoFile(file).catch(() => ({})),
  new Promise((resolve) => setTimeout(() => resolve({}), 10000)),
]);

// Decides whether a picked video needs re-encoding. Ready-to-play files under
// PASS_THROUGH_MAX_BYTES upload untouched — re-encoding them would only add
// minutes of "Preparing" for no benefit. Everything else gets ONE bounded
// re-encode attempt; the compressed result is used ONLY when it is a
// genuinely different, smaller file — any failure falls back to the original,
// so an upload is never rejected just because compression did not help.
const prepareVideoForUpload = async (file, onStage) => {
  if (!(file instanceof File)) return file;
  if (file.size > PICK_MAX_BYTES) {
    throw uploadError('too_large', 'This video is too large — the limit is 300 MB. Try a shorter clip.');
  }
  // Duration gate before any processing: long videos are rejected up front.
  const meta = await probeVideoDuration(file);
  if (meta.duration && meta.duration > MAX_VIDEO_SECONDS) {
    throw uploadError('too_long', 'Videos can be up to 2 minutes. Please trim it.');
  }
  const originalSize = file.size;
  if (file.size <= PASS_THROUGH_MAX_BYTES && isPlayableContainer(file)) {
    console.info('[upload] video pass-through', { name: file.name, size: file.size });
    return file;
  }
  onStage?.('compress');
  let result = file;
  try {
    const compressed = await compressVideoFile(file);
    if (compressed !== file && compressed.size < file.size) result = compressed;
  } catch { /* fall through to the original */ }
  console.info('[upload] video prepare', {
    name: file.name,
    originalSize,
    finalSize: result.size,
    compressed: result !== file,
  });
  return result;
};

const probeVideoFile = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.muted = true;
  video.playsInline = true;
  const done = (value) => { URL.revokeObjectURL(url); resolve(value); };
  video.onloadedmetadata = () => done({
    duration: Number.isFinite(video.duration) ? video.duration : null,
    width: video.videoWidth || null,
    height: video.videoHeight || null,
  });
  video.onerror = () => done({});
  video.src = url;
});

const captureVideoThumbnail = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'auto';
  video.muted = true;
  video.playsInline = true;
  // No crossOrigin: the source is a same-origin blob: URL, and Safari rejects
  // CORS-mode fetches for blob media, which made every capture fail there.
  let settled = false;
  let retried = false;
  const done = (value) => { if (settled) return; settled = true; URL.revokeObjectURL(url); resolve(value); };
  const seekAndRetry = () => {
    if (retried) return done(null);
    retried = true;
    try {
      const target = Math.min(Math.max((video.duration || 1) * 0.25, 0.5), 30);
      if (target > (video.currentTime || 0) + 0.05 && target < (video.duration || Infinity) - 0.05) {
        video.currentTime = target;
        return;
      }
    } catch { /* fall through */ }
    done(null);
  };
  const capture = () => {
    try {
      if (!video.videoWidth || !video.videoHeight) {
        seekAndRetry();
        return;
      }
      const maxDim = 320;
      const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
      canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob && blob.size > 0) return done({ blob, type: 'image/jpeg' });
        seekAndRetry();
      }, 'image/jpeg', 0.8);
    } catch {
      seekAndRetry();
    }
  };
  video.onloadeddata = capture;
  video.onseeked = () => { if (retried) capture(); };
  video.onerror = () => done({ error: `media error code=${video.error?.code ?? 'unknown'}` });
  setTimeout(() => done({ error: 'timeout' }), 15000);
  video.src = url;
  video.load();
});

// Last-resort thumbnail: a branded placeholder frame. Used only when the
// real first frame cannot be produced, so every video post still gets a
// static thumbnail instead of falling back to the video URL.
const makePlaceholderThumb = () => new Promise((resolve) => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 320;
    canvas.height = 180;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 320, 180);
    gradient.addColorStop(0, '#1b1e24');
    gradient.addColorStop(1, '#0b0d10');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 320, 180);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('ochi', 160, 92);
    canvas.toBlob((blob) => resolve(blob && blob.size > 0 ? { blob, type: 'image/jpeg' } : null), 'image/jpeg', 0.8);
  } catch {
    resolve(null);
  }
});

const probeImageFile = (file) => new Promise((resolve) => {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => { URL.revokeObjectURL(url); resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null }); };
  img.onerror = () => { URL.revokeObjectURL(url); resolve({}); };
  img.src = url;
});

let webpSupported = null;
const supportsWebp = () => {
  if (webpSupported !== null) return webpSupported;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    webpSupported = canvas.toDataURL('image/webp').startsWith('data:image/webp');
  } catch { webpSupported = false; }
  return webpSupported;
};

const downscaleImageFile = (file, meta) => new Promise((resolve) => {
  const maxDim = 1600;
  const w = meta?.width || 0;
  const h = meta?.height || 0;
  const needsResize = (w > maxDim || h > maxDim) && w > 0 && h > 0;
  const needsRecompress = file.size > 3 * 1024 * 1024;
  if (!needsResize && !needsRecompress) return resolve(file);
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.onload = () => {
    URL.revokeObjectURL(url);
    try {
      const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || w, img.naturalHeight || h));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round((img.naturalWidth || w) * scale));
      canvas.height = Math.max(1, Math.round((img.naturalHeight || h) * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      // Prefer WebP (~30% smaller than JPEG at the same quality) where the
      // browser supports encoding it; PNG stays PNG only as a fallback.
      const outType = supportsWebp() ? 'image/webp' : (file.type === 'image/png' ? 'image/png' : 'image/jpeg');
      canvas.toBlob((blob) => {
        if (!blob) return resolve(file);
        const ext = outType === 'image/webp' ? 'webp' : outType === 'image/png' ? 'png' : 'jpg';
        const name = String(file.name || 'image').replace(/\.[a-z0-9]+$/i, '') + '.' + ext;
        resolve(new File([blob], name, { type: outType }));
      }, outType, 0.85);
    } catch { resolve(file); }
  };
  img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
  img.src = url;
});

// ===== Cloudinary direct uploads (manual backup) =====
// Set MEDIA_PROVIDER=cloudinary to use the retained Cloudinary upload flow.
// POST the file straight to Cloudinary, then /uploads/finalize returns the
// optimized delivery URLs (q_auto/f_auto transformations are applied by
// cloudinaryService on the backend).
const postFileToCloudinary = (upload, file, onUploadProgress) => {
  const form = new FormData();
  form.append('file', file);
  Object.entries(upload.params || {}).forEach(([key, value]) => form.append(key, String(value)));
  return axios.post(upload.uploadUrl, form, { onUploadProgress, timeout: 0, maxBodyLength: Infinity }).then((response) => response.data);
};

const directCloudinaryUpload = async (file, { resourceType, maxBytes = MAX_UPLOAD_BYTES, onUploadProgress, onStage } = {}) => {
  if (!(file instanceof File)) throw new Error('No file provided.');
  const type = resourceType || detectUploadResourceType(file);
  if (type !== 'video' && file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Files must be ${mb} MB or smaller.`);
  }

  onStage?.('prepare');
  let mediaMeta = null;
  if (type === 'video') {
    file = await prepareVideoForUpload(file, onStage);
    if (file.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw new Error(`This video is too large — the limit is ${mb} MB. Try a shorter clip.`);
    }
    try { mediaMeta = await probeVideoFile(file); } catch { /* metadata is best-effort */ }
  } else {
    try {
      const meta = await probeImageFile(file);
      file = await downscaleImageFile(file, meta);
    } catch { /* metadata is best-effort */ }
  }

  onStage?.('upload');
  const { data: signData } = await api.post('/uploads/sign', { resourceType: type });
  const upload = signData?.upload;
  if (!upload?.uploadUrl) throw new Error('Upload could not be prepared.');
  const cloudinaryResult = await postFileToCloudinary(upload, file, onUploadProgress);
  const publicId = cloudinaryResult?.public_id;
  if (!publicId) throw new Error('Upload did not return a file reference.');
  const { data } = await api.post('/uploads/finalize', {
    publicId,
    resourceType: type,
    duration: mediaMeta?.duration ?? null,
    width: mediaMeta?.width ?? null,
    height: mediaMeta?.height ?? null,
  });
  return data;
};

// The backend selects R2 by default; failed provider checks must not silently
// send new user media to Cloudinary.
let uploadProviderPromise = null;
const getUploadProvider = () => {
  if (!uploadProviderPromise) {
    uploadProviderPromise = api.get('/uploads/provider')
      .then(({ data }) => {
        const provider = String(data?.provider || '').trim().toLowerCase();
        if (provider !== 'r2' && provider !== 'cloudinary') throw new Error('Media upload provider is unavailable.');
        return provider;
      })
      .catch((error) => {
        uploadProviderPromise = null;
        throw error;
      });
  }
  return uploadProviderPromise;
};
const directUpload = async (file, options) =>
  (await getUploadProvider()) === 'r2' ? directR2Upload(file, options) : directCloudinaryUpload(file, options);

const directR2Upload = async (file, { resourceType, maxBytes = MAX_UPLOAD_BYTES, onUploadProgress, onStage } = {}) => {
  if (!(file instanceof File)) throw new Error('No file provided.');
  const type = resourceType || detectUploadResourceType(file);
  // Videos get a compression attempt before the ceiling applies — a big file
  // that compresses under the limit is fine; only what stays too big fails.
  if (type !== 'video' && file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw uploadError('too_large', `This file is too large — the limit is ${mb} MB.`);
  }
  let mime = resolveUploadMime(file, type);

  // Kick off the sign request immediately — it overlaps the (potentially
  // slow) in-browser compression instead of queueing behind it. If
  // compression/downscale changes the mime we sign again below.
  onStage?.('prepare');
  const earlyMime = mime;
  const signPromise = r2Sign({ kind: 'media', resourceType: type, contentType: mime, fileName: file.name });
  signPromise.catch(() => { /* handled when awaited below */ });

  // Prepare the video: ready MP4/WebM files pass through untouched; bigger or
  // unsupported files get one bounded re-encode, with the original as fallback.
  if (type === 'video') {
    file = await prepareVideoForUpload(file, onStage);
    if (file.size > maxBytes) {
      const mb = Math.round(maxBytes / (1024 * 1024));
      throw uploadError('too_large', `This video is too large — the limit is ${mb} MB. Try a shorter clip.`);
    }
    mime = resolveUploadMime(file, type);
  }

  // Videos: probe metadata + poster frame concurrently with the PUT below —
  // they only feed /finalize, which runs after the upload anyway.
  let meta = {};
  let thumbBlob = null;
  let probePromise = null;
  if (type === 'video') {
    probePromise = (async () => {
      try {
        const probed = await probeVideoFile(file);
        const thumb = await captureVideoThumbnail(file);
        if (!thumb?.blob) throw new Error(thumb?.error || 'No first-frame thumbnail was produced.');
        return { meta: probed, thumbBlob: thumb };
      } catch (error) {
        // A missing poster is not worth failing the whole upload — the post
        // falls back to the video itself until playback starts.
        console.warn('[upload] video thumbnail preparation failed', { message: error?.message });
        return { meta: {}, thumbBlob: null };
      }
    })();
  } else {
    try {
      meta = await probeImageFile(file);
      file = await downscaleImageFile(file, meta);
      mime = resolveUploadMime(file, type);
    } catch { /* metadata is best-effort */ }
  }

  let mediaUpload;
  try {
    mediaUpload = mime === earlyMime
      ? await signPromise
      : await r2Sign({ kind: 'media', resourceType: type, contentType: mime, fileName: file.name });
  } catch (error) {
    throw asUploadError(error);
  }
  onStage?.('upload');
  try {
    await putToR2(mediaUpload, file, onUploadProgress);
  } catch (error) {
    throw asUploadError(error);
  }

  if (probePromise) {
    const probed = await probePromise;
    meta = probed.meta || {};
    thumbBlob = probed.thumbBlob || null;
  }

  let thumbKey;
  // Every video gets a thumbnail: the real first frame when available,
  // otherwise a generated placeholder — never the video URL itself.
  const effectiveThumb = thumbBlob?.blob ? thumbBlob : (type === 'video' ? await makePlaceholderThumb() : null);
  if (effectiveThumb?.blob) {
    try {
      const thumbType = effectiveThumb.type === 'image/webp' ? 'image/webp' : 'image/jpeg';
      const thumbName = thumbType === 'image/webp' ? 'thumb.webp' : 'thumb.jpg';
      const thumbUpload = await r2Sign({ kind: 'thumb', resourceType: 'image', contentType: thumbType, fileName: thumbName });
      const thumbFile = new File([effectiveThumb.blob], thumbName, { type: thumbType });
      await putToR2(thumbUpload, thumbFile);
      thumbKey = thumbUpload.key;
    } catch (error) {
      // Thumbnail is best-effort: the post still works without it.
      console.warn('[upload] video thumbnail upload failed', { message: error?.message });
    }
  }

  let data;
  try {
    ({ data } = await api.post('/uploads/r2/finalize', {
      key: mediaUpload.key,
      thumbKey,
      resourceType: type,
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
    }));
  } catch (error) {
    throw asUploadError(error);
  }
  return data;
};

export const uploadVideoFile = async (form, onUploadProgress, onStage) => {
  const file = form instanceof FormData ? form.get('file') : null;
  return directUpload(file, { onUploadProgress, onStage });
};

export const getDiscoverItems = async () => {
  const { data } = await api.get('/dashboard/discover');
  return data;
};

export const getWalletSummary = async () => {
  const { data } = await api.get('/dashboard/wallet');
  return data;
};

export const initializeWalletFunding = async (amount, currency = 'NGN', callbackUrl) => {
  const { data } = await api.post('/dashboard/wallet/fund/initialize', { amount, currency, callbackUrl });
  return data;
};

export const verifyWalletFunding = async (reference) => {
  const { data } = await api.get('/dashboard/wallet/fund/verify', { params: { reference } });
  return data;
};

export const getProfileSummary = async (username) => {
  const user = getStoredSession().user;
  const target = username || user?.username || user?.email?.split('@')[0] || 'creator';
  const { data } = await api.get(`/profiles/${encodeURIComponent(target)}`);
  return data;
};

export const searchProfiles = async (query) => {
  const cleaned = String(query || '').trim();
  if (!cleaned) return { query: cleaned, results: [] };
  const { data } = await api.get('/search/profiles', { params: { q: cleaned } });
  return data;
};

export const getProfilePosts = async (username, { page = 1, limit = 15 } = {}) => {
  const { data } = await api.get(`/profiles/${encodeURIComponent(username)}/posts`, {
    params: { page, limit },
  });
  if (Array.isArray(data)) return { posts: data, page: 1, limit: data.length, total: data.length, hasMore: false };
  return {
    posts: Array.isArray(data?.posts) ? data.posts : [],
    page: Number(data?.page) || page,
    limit: Number(data?.limit) || limit,
    total: Number(data?.total) || 0,
    hasMore: Boolean(data?.hasMore),
  };
};

export const getProfileReshares = async (username) => {
  const { data } = await api.get(`/profiles/${encodeURIComponent(username)}/reshares`);
  return data;
};

export const getProfileRelationships = async (username, type, page = 1) => {
  const { data } = await api.get(`/profiles/${encodeURIComponent(username)}/relationships/${encodeURIComponent(type)}`, { params: { page } });
  return data;
};

export const followProfile = async (username) => {
  const { data } = await api.post(`/profiles/${encodeURIComponent(username)}/follow`);
  return data;
};

export const unfollowProfile = async (username) => {
  const { data } = await api.delete(`/profiles/${encodeURIComponent(username)}/follow`);
  return data;
};

export const rateProfile = async (username, score) => {
  const { data } = await api.post(`/profiles/${encodeURIComponent(username)}/rating`, { score });
  return data;
};

export const updateProfile = async (payload) => {
  const { data } = await api.patch('/profile/me', payload);
  return data;
};

export const getWelcomeStatus = async () => {
  const { data } = await api.get('/profile/me/welcome');
  return data;
};

export const markWelcomeSeen = async () => {
  const { data } = await api.post('/profile/me/welcome-seen');
  return data;
};

export const updateProfilePicture = async (file) => {
  const uploaded = await directUpload(file, {
    resourceType: 'image',
    maxBytes: 10 * 1024 * 1024,
  });
  const pictureUrl = uploaded?.url;
  if (!pictureUrl) throw new Error('Upload did not return a file URL.');
  const { data } = await api.patch('/profile/me', { profilePictureUrl: pictureUrl });
  return data;
};

export const completeComedyOnboarding = async (answers) => {
  const { data } = await api.post('/profile/me/comedy-onboarding', answers);
  return data;
};

export const createLiveRoom = async (payload) => {
  const { data } = await videoApi.post('/videos/live/rooms', payload);
  return data;
};

export const startLiveRoom = async (id) => {
  const { data } = await videoApi.post(`/videos/live/rooms/${id}/start`);
  return data;
};

export const getLiveRoomHostToken = async (roomId) => {
  const { data } = await videoApi.post(`/videos/live/rooms/${roomId}/host-token`);
  return data;
};

export const getLiveRoomViewerToken = async (roomId) => {
  const { data } = await videoApi.post(`/videos/live/rooms/${roomId}/viewer-token`);
  return data;
};

export const removeLiveRoomParticipant = async (roomId, identity) => {
  const { data } = await videoApi.post(`/videos/live/rooms/${roomId}/participants/remove`, { identity });
  return data;
};

export const endLiveRoom = async (id) => {
  const { data } = await videoApi.post(`/videos/live/rooms/${id}/end`);
  return data;
};

export const getNotifications = async (type) => {
  const { data } = await api.get('/dashboard/notifications', { params: type && type !== 'all' ? { type } : undefined });
  return data;
};

export const markNotificationRead = async (id) => {
  const { data } = await api.patch(`/dashboard/notifications/${id}/read`);
  return data;
};

export const markAllNotificationsRead = async () => {
  const { data } = await api.post('/dashboard/notifications/read-all');
  return data;
};

export const getActivityFeed = async () => {
  const { data } = await api.get('/dashboard/activity');
  return data;
};

export const getRooms = async ({ signal } = {}) => {
  const { data } = await api.get('/rooms', { signal });
  return data;
};

export const getFeedVideoAd = async () => {
  const { data } = await api.get('/rooms/feed-ad');
  return data.ad;
};

export const getRoomPayoutBanks = async (currency) => {
  const { data } = await api.get('/rooms/payout/banks', { params: { currency } });
  return data.banks;
};

export const getRoomPayoutSettings = async () => {
  const { data } = await api.get('/rooms/payout/settings');
  return data.payout;
};

export const saveRoomPayoutSettings = async (payload) => {
  const { data } = await api.put('/rooms/payout/settings', payload);
  return data;
};

export const getRoomPosts = async (roomKey, { signal } = {}) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/posts`, { signal });
  return data;
};

export const getRoomNewPostCount = async (roomKey, since) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/new-count`, { params: { since } });
  return data;
};

export const getRoomTopPosts = async (roomKey) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/top`);
  return data;
};

export const getRoomWinner = async (roomKey) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/winner`);
  return data;
};

export const getRoomWinnerHistory = async (roomKey) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/winners`);
  return data;
};

export const createRoomPost = async (roomKey, payload) => {
  const { data } = await api.post(`/rooms/${encodeURIComponent(roomKey)}/posts`, payload);
  return data;
};

export const likeRoomPost = async (postId) => {
  const { data } = await api.post(`/rooms/posts/${encodeURIComponent(postId)}/like`);
  return data;
};

export const commentRoomPost = async (postId, text) => {
  const { data } = await api.post(`/rooms/posts/${encodeURIComponent(postId)}/comments`, { text });
  return data;
};

export const updateRoomPost = async (postId, text) => {
  const { data } = await api.patch(`/rooms/posts/${encodeURIComponent(postId)}`, { text });
  return data;
};

export const deleteRoomPost = async (postId, { confirmWinning = false } = {}) => {
  const { data } = await api.delete(`/rooms/posts/${encodeURIComponent(postId)}`, { data: { confirmWinning } });
  return data;
};

export const getAnnouncementStatus = async () => {
  const { data } = await api.get('/announcements/active');
  return data;
};

export const markAnnouncementSeen = async (id) => {
  const { data } = await api.post(`/announcements/${encodeURIComponent(id)}/seen`);
  return data;
};

export { getStoredSession, persistSession };

export const uploadAsset = async (payload) => {
  const { data } = await api.post('/dashboard/upload', payload);
  return data;
};
