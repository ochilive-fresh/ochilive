import axios from 'axios';
import { getStoredSession } from '../utils/session';
import { TERMS_VERSION } from '../config/terms';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');
const API_ROOT = API_BASE_URL.endsWith('/api') ? API_BASE_URL : `${API_BASE_URL}/api`;

const authHeaders = () => ({
  Authorization: `Bearer ${getStoredSession().token || ''}`,
  'Content-Type': 'application/json',
});

// Generous timeout: a sleeping backend can take ~a minute to answer.
export const getTermsStatus = async (version = TERMS_VERSION) => {
  const { data } = await axios.get(`${API_ROOT}/terms/status`, { params: { version }, headers: authHeaders(), timeout: 45000 });
  return data;
};

export const acceptTerms = async (version = TERMS_VERSION) => {
  const { data } = await axios.post(`${API_ROOT}/terms/accept`, { version }, { headers: authHeaders(), timeout: 45000 });
  return data;
};

export const describeTermsError = (error) => {
  if (error?.code === 'ECONNABORTED' || error?.code === 'ETIMEDOUT') {
    return 'Request timed out — the server is taking too long to respond.';
  }
  if (!error?.response) {
    return 'Network error — cannot reach the server (offline or blocked by CORS).';
  }
  const status = error.response.status;
  if (status === 401) return 'Session expired (401) — please sign in again.';
  if (status === 403) return 'Access denied (403).';
  if (status === 502 || status === 503 || status === 504) return `Server is waking up or unavailable (${status}).`;
  return `Server error (${status}).`;
};
