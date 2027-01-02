import axios, { AxiosError } from 'axios';

const BASE = '/api';

const api = axios.create({
  baseURL: BASE,
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const reqUrl = config.url ?? '';
  const alreadyHasAuth = Boolean(config.headers?.Authorization || (config.headers as { get?: (k: string) => unknown })?.get?.('Authorization'));
  // Never overwrite an explicit Authorization header (e.g., Admin Portal Bearer token!)
  if (!alreadyHasAuth && !reqUrl.includes('/admin/')) {
    const token = localStorage.getItem('nnp_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (err: AxiosError) => {
    const reqUrl = err.config?.url ?? '';
    const isAuthAttempt =
      reqUrl.includes('/auth/login') ||
      reqUrl.includes('/auth/signup') ||
      reqUrl.includes('/auth/google') ||
      reqUrl.includes('/auth/forgot-password') ||
      reqUrl.includes('/auth/reset-password') ||
      reqUrl.includes('/auth/change-password') ||
      reqUrl.includes('/admin/') ||
      (err.config?.method === 'delete' && reqUrl.includes('/users/profile'));

    if (err.response?.status === 401 && !isAuthAttempt) {
      localStorage.removeItem('nnp_token');
      localStorage.removeItem('nnp_user');
      window.location.reload();
    }
    return Promise.reject(err);
  }
);

/**
 * Safely extract a readable string error message from Axios/fetch/Vercel errors.
 * Prevents React error #31 when an error payload is an object like { code, message }.
 */
export function getErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (!err) return fallback;
  if (typeof err === 'string') return err;

  const data = (err as { response?: { data?: unknown } })?.response?.data;
  if (typeof data === 'string' && data.trim()) {
    return data.length > 180 ? fallback : data.trim();
  }
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
    if (obj.error && typeof obj.error === 'object') {
      const nested = obj.error as Record<string, unknown>;
      if (typeof nested.message === 'string' && nested.message.trim()) return nested.message;
      if (typeof nested.code === 'string' && nested.code.trim()) return nested.code;
    }
    if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  }

  const msg = (err as { message?: unknown })?.message;
  if (typeof msg === 'string' && msg.trim()) return msg;
  return fallback;
}

export default api;

// --- Auth ---
export const authApi = {
  config: () => api.get('/auth/config'),
  checkUsername: (username: string, excludeId?: string) =>
    api.get(`/auth/check-username?username=${encodeURIComponent(username)}${excludeId ? `&excludeId=${encodeURIComponent(excludeId)}` : ''}`),
  signup: (data: { name: string; username?: string; email: string; password: string }) =>
    api.post('/auth/signup', data),
  login: (data: { identifier: string; password: string }) =>
    api.post('/auth/login', data),
  google: (credential: string) =>
    api.post('/auth/google', { credential }),
  logout: () => api.post('/auth/logout'),
  forgotPassword: (identifier: string) =>
    api.post('/auth/forgot-password', { identifier }),
  resetPassword: (data: { identifier: string; code: string; newPassword: string }) =>
    api.post('/auth/reset-password', data),
  changePassword: (data: { currentPassword?: string; newPassword: string }) =>
    api.post('/auth/change-password', data),
  me: () => api.get('/auth/me'),
};

// --- Users ---
export const usersApi = {
  search: (username: string) => api.get(`/users/search?username=${encodeURIComponent(username)}`),
  searchMany: (q: string) => api.get(`/users/search?q=${encodeURIComponent(q)}&multi=1`),
  updateProfile: (data: { name?: string; username?: string; bio?: string; avatar?: string }) =>
    api.patch('/users/profile', data),
  updateProfileJson: (data: {
    name?: string;
    username?: string;
    bio?: string;
    hideOnline?: boolean;
    hideReadReceipts?: boolean;
    moodEmoji?: string;
    moodText?: string;
    anthemTitle?: string;
    anthemSongId?: string;
    avatarFrame?: string;
    customRingtone?: string;
  }) => api.patch('/users/profile', data),
  deleteAccount: (data: { password?: string; confirm?: string }) =>
    api.delete('/users/profile', { data }),
};

// --- Friends ---
export const friendsApi = {
  sendRequest: (username: string) =>
    api.post('/friends/request', { toUserId: username }),
  getRequests: () => api.get('/friends/requests'),
  respondRequest: (requestId: string, action: 'accept' | 'reject') =>
    api.patch(`/friends/request/${requestId}`, { action }),
  getFriends: () => api.get('/friends'),
  removeFriend: (friendId: string) =>
    api.delete(`/friends/${friendId}`),
  blockUser: (userId: string) =>
    api.post('/friends/block', { userId }),
};

export interface UploadMessagePayload {
  content?: string;
  replyTo?: string;
  file?: string;
  fileName?: string;
  fileType?: string;
  isViewOnce?: boolean;
  meta?: Record<string, unknown>;
}

// --- Conversations ---
export const conversationsApi = {
  getAll: () => api.get('/conversations'),
  getOrCreate: (friendId: string) =>
    api.post('/conversations', { friendId }),
  getMessages: (convId: string, page = 1) =>
    api.get(`/conversations/${convId}/messages?page=${page}`),
  sendMessage: (convId: string, data: UploadMessagePayload) =>
    api.post(`/conversations/${convId}/messages`, data, { timeout: 30000 }),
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
  getSignal: (id: string) => api.get(`/calls/signal?id=${encodeURIComponent(id)}`),
  getPendingSignals: () => api.get('/calls/signal?pending=1'),
  getLogs: () => api.get('/calls'),
  saveLog: (data: {
    peerId: string;
    convId?: string | null;
    callType: 'voice' | 'video';
    status: 'completed' | 'missed' | 'declined' | 'busy' | 'no-answer' | 'cancelled';
    duration: number;
  }) => api.post('/calls', data),
};

// --- Groups ---
export const groupsApi = {
  create: (data: { name: string; memberIds: string[]; description?: string }) =>
    api.post('/groups', data),
  getAll: () => api.get('/groups'),
  getMessages: (groupId: string, page = 1) =>
    api.get(`/groups/${groupId}/messages?page=${page}`),
  sendMessage: (groupId: string, data: UploadMessagePayload) =>
    api.post(`/groups/${groupId}/messages`, data, { timeout: 30000 }),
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
