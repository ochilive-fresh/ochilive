import axios from 'axios';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const buildApiUrl = (path) => `${API_BASE_URL}${API_BASE_URL.endsWith('/api') ? '' : '/api'}${path}`;

export const getMyWins = async () => {
  const { data } = await axios.get(buildApiUrl('/winners/mine'));
  return data?.wins || [];
};

export const celebrateWin = async (id) => {
  await axios.post(buildApiUrl(`/winners/${encodeURIComponent(id)}/celebrate`));
};
