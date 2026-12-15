import axios from 'axios';
import { getStoredSession, clearSession } from '../utils/session';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const api = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const { token, user } = getStoredSession();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  if (user?.id) config.headers['X-Ochi-User-ID'] = user.id;
  if (user?.email) config.headers['X-Ochi-User-Email'] = user.email;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && error?.response?.data?.code === 'SESSION_ACCOUNT_NOT_FOUND') {
      clearSession();
      if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
        window.location.assign('/login?reason=session-expired');
      }
    }
    return Promise.reject(error);
  },
);

// Admin endpoints require an authenticated session whose user has admin privileges.
// See docs/ADMIN_API.md for the backend contract.

export const getAdminOverview = async () => {
  const { data } = await api.get('/admin/overview');
  return data;
};

export const getAdminUsers = async ({ q = '', page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/users', { params: { q, page, limit } });
  return data;
};

export const updateAdminUserStatus = async (userId, status) => {
  const { data } = await api.patch(`/admin/users/${encodeURIComponent(userId)}/status`, { status });
  return data;
};

export const deleteAdminUser = async (userId) => {
  const { data } = await api.delete(`/admin/users/${encodeURIComponent(userId)}`);
  return data;
};

export const getAdminContent = async ({ type = 'videos', page = 1, limit = 20, q = '', status = '' } = {}) => {
  const { data } = await api.get('/admin/content', { params: { type, page, limit, q, status } });
  return data;
};

export const getAdminPost = async (contentId) => {
  const { data } = await api.get(`/admin/content/${encodeURIComponent(contentId)}`);
  return data;
};

export const updateAdminPost = async (contentId, { title, description } = {}) => {
  const { data } = await api.patch(`/admin/content/${encodeURIComponent(contentId)}`, { title, description });
  return data;
};

export const setAdminPostStatus = async (contentId, status) => {
  const { data } = await api.post(`/admin/content/${encodeURIComponent(contentId)}/status`, { status });
  return data;
};

export const toggleAdminPostPin = async (contentId) => {
  const { data } = await api.post(`/admin/content/${encodeURIComponent(contentId)}/pin`);
  return data;
};

export const adjustAdminPostEngagement = async (contentId, { metric, mode, amount }) => {
  const { data } = await api.post(`/admin/content/${encodeURIComponent(contentId)}/engagement`, { metric, mode, amount });
  return data;
};

export const getAdminUserDetail = async (userId) => {
  const { data } = await api.get(`/admin/users/${encodeURIComponent(userId)}`);
  return data;
};

export const getAdminFollowerAccounts = async ({ q = '', page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/followers/accounts', { params: { q, page, limit } });
  return data;
};

export const getAdminFollowerAccount = async (userId) => {
  const { data } = await api.get(`/admin/followers/accounts/${encodeURIComponent(userId)}`);
  return data;
};

export const adjustAdminFollowers = async (userId, { mode, amount }) => {
  const { data } = await api.post(`/admin/followers/accounts/${encodeURIComponent(userId)}/adjust`, { mode, amount });
  return data;
};

export const getAdminPrizeClaims = async ({ status = '', page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/prize-claims', { params: { status, page, limit } });
  return data;
};

export const getAdminPrizeClaim = async (claimId) => {
  const { data } = await api.get(`/admin/prize-claims/${encodeURIComponent(claimId)}`);
  return data;
};

export const markAdminPrizeClaimPaid = async (claimId, { paymentReference = '', paidAt = '' } = {}) => {
  const { data } = await api.post(`/admin/prize-claims/${encodeURIComponent(claimId)}/paid`, { paymentReference, paidAt });
  return data;
};

export const rejectAdminPrizeClaim = async (claimId, reason) => {
  const { data } = await api.post(`/admin/prize-claims/${encodeURIComponent(claimId)}/reject`, { reason });
  return data;
};

export const getAdminFollowerLogs = async ({ page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/followers/logs', { params: { page, limit } });
  return data;
};

export const getAdminActivity = async ({ page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/activity', { params: { page, limit } });
  return data;
};

export const deleteAdminContent = async (contentId) => {
  const { data } = await api.delete(`/admin/content/${encodeURIComponent(contentId)}`);
  return data;
};

export const getAdminRooms = async ({ status = '', page = 1, limit = 20 } = {}) => {
  const { data } = await api.get('/admin/rooms', { params: { status, page, limit } });
  return data;
};

export const endAdminRoom = async (roomId) => {
  const { data } = await api.post(`/admin/rooms/${encodeURIComponent(roomId)}/end`);
  return data;
};

export const deleteAdminRoom = async (roomId) => {
  const { data } = await api.delete(`/admin/rooms/${encodeURIComponent(roomId)}`);
  return data;
};

export const getAdminAds = async () => {
  const { data } = await api.get('/admin/ads');
  return data;
};

export const createAdminAd = async (payload) => {
  const { data } = await api.post('/admin/ads', payload);
  return data;
};

export const updateAdminAd = async (adId, payload) => {
  const { data } = await api.patch(`/admin/ads/${encodeURIComponent(adId)}`, payload);
  return data;
};

export const setAdminAdStatus = async (adId, status) => {
  const { data } = await api.post(`/admin/ads/${encodeURIComponent(adId)}/status`, { status });
  return data;
};

export const deleteAdminAd = async (adId) => {
  const { data } = await api.delete(`/admin/ads/${encodeURIComponent(adId)}`);
  return data;
};

export const uploadAdminAdMedia = async (file) => {
  const form = new FormData();
  form.append('file', file);
  const { data } = await api.post('/admin/ads/upload', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return data;
};

// Community room management (content rooms: Dark Humor, Jokes, future rooms)
export const getAdminCommunityRooms = async () => {
  const { data } = await api.get('/admin/community-rooms');
  return data;
};

export const updateAdminCommunityRoom = async (roomKey, { active }) => {
  const { data } = await api.patch(`/admin/community-rooms/${encodeURIComponent(roomKey)}`, { active });
  return data;
};

export const getAdminCommunityRoomPosts = async (roomKey, { q = '', sort = 'newest', filter = 'all', page = 1, limit = 20 } = {}) => {
  const { data } = await api.get(`/admin/community-rooms/${encodeURIComponent(roomKey)}/posts`, {
    params: { q, sort, filter, page, limit },
  });
  return data;
};

export const adjustAdminRoomPostLikes = async (postId, { mode, amount }) => {
  const { data } = await api.post(`/admin/community-rooms/posts/${encodeURIComponent(postId)}/likes`, { mode, amount });
  return data;
};

export const setAdminRoomPostHidden = async (postId, hidden, options = {}) => {
  const { data } = await api.post(`/admin/community-rooms/posts/${encodeURIComponent(postId)}/visibility`, { hidden, ...options });
  return data;
};

export const getAdminRoomPostWinningWin = async (postId) => {
  const { data } = await api.get(`/admin/community-rooms/posts/${encodeURIComponent(postId)}/winning-win`);
  return data;
};

export const setAdminRoomPostPinned = async (postId, pinned) => {
  const { data } = await api.post(`/admin/community-rooms/posts/${encodeURIComponent(postId)}/pin`, { pinned });
  return data;
};

export const deleteAdminRoomPost = async (postId, options = {}) => {
  const { data } = await api.delete(`/admin/community-rooms/posts/${encodeURIComponent(postId)}`, { data: options });
  return data;
};
