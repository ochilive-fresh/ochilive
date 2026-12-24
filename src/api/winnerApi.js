import axios from 'axios';
import { getStoredSession } from '../utils/session';

import { API_ROOT } from '../config/api';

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
