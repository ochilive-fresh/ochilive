import axios from 'axios';
import { getStoredSession } from '../utils/session';
import { TERMS_VERSION } from '../config/terms';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const authHeaders = () => ({
  Authorization: `Bearer ${getStoredSession().token || ''}`,
  'Content-Type': 'application/json',
});

export const getTermsStatus = async (version = TERMS_VERSION) => {
  const { data } = await axios.get(`${API_ROOT}/terms/status`, { params: { version }, headers: authHeaders(), timeout: 15000 });
  return data;
};

export const acceptTerms = async (version = TERMS_VERSION) => {
  const { data } = await axios.post(`${API_ROOT}/terms/accept`, { version }, { headers: authHeaders(), timeout: 15000 });
  return data;
};
