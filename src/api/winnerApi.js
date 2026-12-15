import axios from 'axios';
import { getStoredSession } from '../utils/session';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const api = axios.create({
  baseURL: API_ROOT,
  headers: { 'Content-Type': 'application/json' },
  timeout: 30000,
});

api.interceptors.request.use((config) => {
  const { token, user } = getStoredSession();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  if (user?.id) config.headers['X-Ochi-User-ID'] = user.id;
  if (user?.email) config.headers['X-Ochi-User-Email'] = user.email;
  return config;
});

export const getMyWins = async () => {
  const { data } = await api.get('/winners/mine');
  return data?.wins || [];
};

export const celebrateWin = async (id) => {
  await api.post(`/winners/${encodeURIComponent(id)}/celebrate`);
};
