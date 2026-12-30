import axios, { AxiosError } from 'axios';

const BASE = '/api';

const api = axios.create({
  baseURL: BASE,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('nnp_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: AxiosError) => {
    if (err.response?.status === 401) {
      localStorage.removeItem('nnp_token');
      localStorage.removeItem('nnp_user');
      window.location.reload();
    }
    return Promise.reject(err);
  }
);

export default api;

// --- Auth ---
export const authApi = {
  signup: (data: { name: string; email: string; password: string }) =>
    api.post('/auth/signup', data),
  login: (data: { email: string; password: string }) =>
    api.post('/auth/login', data),
  logout: () => api.post('/auth/logout'),
  forgotPassword: (email: string) =>
    api.post('/auth/forgot-password', { email }),
  me: () => api.get('/auth/me'),
};

// --- Users ---
export const usersApi = {
  search: (userId: string) => api.get(`/users/search?userId=${encodeURIComponent(userId)}`),
  updateProfile: (data: FormData) =>
    api.patch('/users/profile', data, {
      headers: { 'Content-Type': 'multipart/form-data' },
    }),
  updateProfileJson: (data: { name?: string; bio?: string }) =>
    api.patch('/users/profile', data),
};

// --- Friends ---
export const friendsApi = {
  sendRequest: (toUserId: string) =>
    api.post('/friends/request', { toUserId }),
  getRequests: () => api.get('/friends/requests'),
  respondRequest: (requestId: string, action: 'accept' | 'reject') =>
    api.patch(`/friends/request/${requestId}`, { action }),
  getFriends: () => api.get('/friends'),
  removeFriend: (friendId: string) =>
    api.delete(`/friends/${friendId}`),
  blockUser: (userId: string) =>
    api.post('/friends/block', { userId }),
};

// --- Conversations ---
export const conversationsApi = {
  getAll: () => api.get('/conversations'),
  getOrCreate: (friendId: string) =>
    api.post('/conversations', { friendId }),
  getMessages: (convId: string, page = 1) =>
    api.get(`/conversations/${convId}/messages?page=${page}`),
  sendMessage: (convId: string, data: FormData | { content: string; replyTo?: string }) =>
    api.post(`/conversations/${convId}/messages`, data,
      data instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {}
    ),
  editMessage: (convId: string, msgId: string, content: string) =>
    api.patch(`/conversations/${convId}/messages/${msgId}`, { content }),
  deleteMessage: (convId: string, msgId: string) =>
    api.delete(`/conversations/${convId}/messages/${msgId}`),
  reactMessage: (convId: string, msgId: string, emoji: string) =>
    api.post(`/conversations/${convId}/messages/${msgId}/react`, { emoji }),
  markSeen: (convId: string) =>
    api.post(`/conversations/${convId}/seen`),
  search: (convId: string, q: string) =>
    api.get(`/conversations/${convId}/search?q=${encodeURIComponent(q)}`),
};

// --- Calls ---
export const callsApi = {
  signal: (data: { toUserId: string; type: string; payload?: unknown; convId?: string; callType?: 'voice' | 'video' }) =>
    api.post('/calls/signal', data),
};
export const groupsApi = {
  create: (data: { name: string; memberIds: string[]; description?: string }) =>
    api.post('/groups', data),
  getAll: () => api.get('/groups'),
  getMessages: (groupId: string, page = 1) =>
    api.get(`/groups/${groupId}/messages?page=${page}`),
  sendMessage: (groupId: string, data: FormData | { content: string; replyTo?: string }) =>
    api.post(`/groups/${groupId}/messages`, data,
      data instanceof FormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {}
    ),
  editMessage: (groupId: string, msgId: string, content: string) =>
    api.patch(`/groups/${groupId}/messages/${msgId}`, { content }),
  deleteMessage: (groupId: string, msgId: string) =>
    api.delete(`/groups/${groupId}/messages/${msgId}`),
  addMember: (groupId: string, userId: string) =>
    api.post(`/groups/${groupId}/members`, { userId }),
  removeMember: (groupId: string, userId: string) =>
    api.delete(`/groups/${groupId}/members/${userId}`),
  reactMessage: (groupId: string, msgId: string, emoji: string) =>
    api.post(`/groups/${groupId}/messages/${msgId}/react`, { emoji }),
  leave: (groupId: string) =>
    api.post(`/groups/${groupId}/leave`),
  updateGroup: (groupId: string, data: { name?: string; description?: string }) =>
    api.patch(`/groups/${groupId}`, data),
};
