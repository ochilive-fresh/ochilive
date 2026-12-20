import axios from 'axios';
import { getStoredSession, persistSession, clearSession } from '../utils/session';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const api = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

const videoApi = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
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

const retryOnceOnNetworkError = (instance) => (error) => {
  const config = error?.config;
  const method = String(config?.method || 'get').toLowerCase();
  const retryable = !error?.response || error.code === 'ECONNABORTED' || error.code === 'ERR_NETWORK';
  if (!config || config.__retried || !retryable || (method !== 'get' && method !== 'head')) {
    return Promise.reject(error);
  }
  config.__retried = true;
  return instance.request(config);
};

api.interceptors.response.use((response) => response, retryOnceOnNetworkError(api));
videoApi.interceptors.response.use((response) => response, retryOnceOnNetworkError(videoApi));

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

export const getVideoFeedPage = async (mode = 'for_you', cursor = null) => {
  const { data } = await videoApi.get('/videos/', { params: { mode, ...(cursor ? { cursor: JSON.stringify(cursor) } : {}) } });
  return data;
};

export const getVideoById = async (id) => {
  const { data } = await videoApi.get(`/videos/${encodeURIComponent(id)}`);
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

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;
const VIDEO_EXTENSIONS = ['mp4', 'mov', 'webm', 'm4v', '3gp'];

const detectUploadResourceType = (file) => {
  const mime = String(file?.type || '').split(';')[0].trim().toLowerCase();
  const ext = String(file?.name || '').split('.').pop()?.toLowerCase() || '';
  return mime.startsWith('video/') || (!mime && VIDEO_EXTENSIONS.includes(ext)) ? 'video' : 'image';
};

const postFileToCloudinary = (upload, file, onUploadProgress) => {
  const form = new FormData();
  form.append('file', file);
  Object.entries(upload.params || {}).forEach(([key, value]) => form.append(key, String(value)));
  return axios.post(upload.uploadUrl, form, { onUploadProgress, timeout: 0 }).then((response) => response.data);
};

const directCloudinaryUpload = async (file, { folder, resourceType, maxBytes = MAX_UPLOAD_BYTES, onUploadProgress } = {}) => {
  if (!(file instanceof File)) throw new Error('No file provided.');
  if (file.size > maxBytes) {
    const mb = Math.round(maxBytes / (1024 * 1024));
    throw new Error(`Files must be ${mb} MB or smaller.`);
  }
  const type = resourceType || detectUploadResourceType(file);
  const { data: signData } = await api.post('/uploads/sign', { resourceType: type, folder });
  const upload = signData?.upload;
  if (!upload?.uploadUrl) throw new Error('Upload could not be prepared.');
  const cloudinaryResult = await postFileToCloudinary(upload, file, onUploadProgress);
  const publicId = cloudinaryResult?.public_id;
  if (!publicId) throw new Error('Upload did not return a file reference.');
  const { data } = await api.post('/uploads/finalize', { publicId, resourceType: type });
  return data;
};

export const uploadVideoFile = async (form, onUploadProgress) => {
  const file = form instanceof FormData ? form.get('file') : null;
  const { user } = getStoredSession();
  const resourceType = file instanceof File ? detectUploadResourceType(file) : 'video';
  const folder = `ochi-live/${resourceType === 'video' ? 'videos' : 'images'}/${user?.id || 'unknown'}`;
  return directCloudinaryUpload(file, { folder, resourceType, onUploadProgress });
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

export const getProfilePosts = async (username) => {
  const { data } = await api.get(`/profiles/${encodeURIComponent(username)}/posts`);
  return data;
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
  const uploaded = await directCloudinaryUpload(file, {
    folder: 'ochi-live/profile-pictures',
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

export const getRooms = async () => {
  const { data } = await api.get('/rooms');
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

export const getRoomPosts = async (roomKey) => {
  const { data } = await api.get(`/rooms/${encodeURIComponent(roomKey)}/posts`);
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
