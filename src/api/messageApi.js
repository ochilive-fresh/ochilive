import { API_ROOT } from '../config/api';
import { sharePendingFetch } from '../utils/pendingRequests';

const API_BASE = `${API_ROOT}/messages`;

const getAuthHeader = () => ({
  Authorization: `Bearer ${sessionStorage.getItem('ochi_token') || localStorage.getItem('ochi_token') || ''}`,
  'Content-Type': 'application/json',
});

const fetchJson = (url, options = {}) =>
  fetch(url, { ...options, signal: options.signal || AbortSignal.timeout(30000) });

const parseResponse = async (response) => {
  const text = await response.text();
  if (!text) return {};

  try {
    return JSON.parse(text);
  } catch {
    const contentType = response.headers.get('content-type') || '';
    const detail = contentType.includes('text/html')
      ? 'The messages API returned an HTML page. Check that the backend API is running and the frontend proxy is configured.'
      : text.slice(0, 180).replace(/\s+/g, ' ').trim();
    return {
      message: `Messages request failed (${response.status}). ${detail || 'The server returned an empty or invalid response.'}`,
      success: false,
    };
  }
};

export const messageApi = {
  // Send a message
  sendMessage: async (receiverId, text, mediaUrl = '', mediaType = '', replyTo = '') => {
    const response = await fetchJson(`${API_BASE}/send`, {
      method: 'POST',
      headers: getAuthHeader(),
      body: JSON.stringify({
        receiverId,
        text,
        mediaUrl,
        mediaType,
        ...(replyTo ? { replyTo } : {}),
      }),
    });

    const payload = await parseResponse(response);
    if (!response.ok) {
      const error = new Error(payload?.message || 'Unable to send the message right now.');
      error.response = { data: payload, status: response.status };
      throw error;
    }

    return payload;
  },

  // Get conversations with optional tab filter
  getConversations: async (tab = 'messages') => {
    const url = `${API_BASE}/conversations?tab=${tab}`;
    return sharePendingFetch(url, async () => {
      const response = await fetchJson(url, { headers: getAuthHeader() });
      return response.json();
    });
  },

  // Get or create a direct conversation with a user
  getOrCreateConversation: async (userId) => {
    const response = await fetchJson(`${API_BASE}/with/${encodeURIComponent(userId)}`, {
      headers: getAuthHeader(),
    });
    return response.json();
  },

  // Get messages in a conversation
  getMessages: async (conversationId, limit = 50, skip = 0) => {
    const response = await fetchJson(
      `${API_BASE}/conversation/${conversationId}?limit=${limit}&skip=${skip}`,
      { headers: getAuthHeader() }
    );
    const payload = await response.json();
    if (!response.ok) {
      const error = new Error(payload?.message || 'Unable to load this conversation.');
      error.response = { data: payload, status: response.status };
      throw error;
    }
    return payload;
  },

  // Accept a message request
  acceptMessageRequest: async (conversationId) => {
    const response = await fetchJson(`${API_BASE}/accept/${conversationId}`, {
      method: 'PUT',
      headers: getAuthHeader(),
    });
    return response.json();
  },

  // Delete/Reject a conversation
  deleteConversation: async (conversationId) => {
    const response = await fetchJson(`${API_BASE}/conversation/${conversationId}`, {
      method: 'DELETE',
      headers: getAuthHeader(),
    });
    return response.json();
  },

  // Get unread message count
  getUnreadCount: async () => {
    const response = await fetchJson(`${API_BASE}/unread-count`, {
      headers: getAuthHeader(),
    });
    return response.json();
  },

  // Block a user
  blockUser: async (targetUserId) => {
    const response = await fetchJson(`${API_BASE}/block`, {
      method: 'POST',
      headers: getAuthHeader(),
      body: JSON.stringify({ targetUserId }),
    });
    return response.json();
  },

  // ===== ADVANCED FEATURES =====

  // Add/remove reaction to message
  addReaction: async (messageId, emoji) => {
    const response = await fetchJson(`${API_BASE}/reaction`, {
      method: 'POST',
      headers: getAuthHeader(),
      body: JSON.stringify({ messageId, emoji }),
    });
    return response.json();
  },

  // Mark message as read
  markMessageAsRead: async (messageId) => {
    const response = await fetchJson(`${API_BASE}/mark-read/${messageId}`, {
      method: 'PUT',
      headers: getAuthHeader(),
    });
    return response.json();
  },

  // Set typing indicator
  setTypingIndicator: async (conversationId, isTyping) => {
    const response = await fetchJson(`${API_BASE}/typing`, {
      method: 'POST',
      headers: getAuthHeader(),
      body: JSON.stringify({ conversationId, isTyping }),
    });
    return response.json();
  },

  // Toggle notification mute
  toggleNotificationMute: async (conversationId) => {
    const response = await fetchJson(`${API_BASE}/mute/${conversationId}`, {
      method: 'PUT',
      headers: getAuthHeader(),
    });
    return response.json();
  },
};

export default messageApi;
