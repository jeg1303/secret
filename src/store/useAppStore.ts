import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser, ActiveSection, Conversation, Group, Message } from '../types';
import type { CallState } from '../components/call/CallModal';

function computeTotalUnread(conversations: Conversation[], groups: Group[]): number {
  const convSum = conversations.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
  const groupSum = groups.reduce((acc, g) => acc + (g.unreadCount ?? 0), 0);
  return convSum + groupSum;
}

export interface ViewProfileTarget {
  userId: string;
  requestId?: string; // present when opened from incoming friend request (shows Accept/Decline!)
  onResponded?: () => void;
}

interface AppState {
  // Auth
  user: AuthUser | null;
  token: string | null;
  setAuth: (user: AuthUser, token: string) => void;
  clearAuth: () => void;

  // Theme & Customization
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (t: 'light' | 'dark') => void;
  chatAccent: string;
  chatWallpaper: string;
  setChatAccent: (id: string) => void;
  setChatWallpaper: (id: string) => void;

  // App Lock PIN & Biometrics (Fingerprint / Face ID / Windows Hello)
  appLockPin: string;
  setAppLockPin: (pin: string) => void;
  biometricEnabled: boolean;
  biometricCredId: string;
  setBiometric: (enabled: boolean, credId?: string) => void;

  // Muted & Locked (Vault) chats / groups
  mutedIds: string[];
  toggleMuteChat: (id: string) => void;
  lockedChatIds: string[];
  toggleLockChat: (id: string) => void;

  // Per-chat custom themes & UI density / font scale
  chatThemes: Record<string, { accent?: string; wallpaper?: string; bubbleStyle?: 'glass' | 'pill' | 'flat' }>;
  setChatTheme: (chatId: string, cfg: { accent?: string; wallpaper?: string; bubbleStyle?: 'glass' | 'pill' | 'flat' }) => void;
  chatDensity: 'cozy' | 'compact';
  setChatDensity: (d: 'cozy' | 'compact') => void;
  fontScale: number;
  setFontScale: (n: number) => void;

  // Multi-account quick switch & custom friend ringtones
  savedAccounts: { user: AuthUser; token: string }[];
  saveAccount: (user: AuthUser, token: string) => void;
  switchAccount: (userId: string) => void;
  removeSavedAccount: (userId: string) => void;
  friendRingtones: Record<string, string>;
  setFriendRingtone: (friendId: string, tone: string) => void;

  // Notifications & Sounds
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  toggleNotifications: () => void;
  setNotificationsEnabled: (v: boolean) => void;
  toggleSound: () => void;

  // Navigation
  activeSection: ActiveSection;
  setActiveSection: (s: ActiveSection) => void;

  // View other user profile modal
  viewProfile: ViewProfileTarget | null;
  openUserProfile: (target: ViewProfileTarget) => void;
  closeUserProfile: () => void;

  // Active chat
  activeConvId: string | null;
  activeGroupId: string | null;
  setActiveConv: (id: string | null) => void;
  setActiveGroup: (id: string | null) => void;

  // Conversations cache
  conversations: Conversation[];
  setConversations: (c: Conversation[]) => void;
  updateConversation: (c: Conversation) => void;
  addConversationMessage: (convId: string, msg: Message, incrementUnread?: boolean) => void;
  clearConvUnread: (convId: string) => void;

  // Groups cache
  groups: Group[];
  setGroups: (g: Group[]) => void;
  updateGroup: (g: Group) => void;
  addGroupMessage: (groupId: string, msg: Message, incrementUnread?: boolean) => void;
  clearGroupUnread: (groupId: string) => void;

  // Mobile nav
  mobilePanel: 'sidebar' | 'list' | 'chat';
  setMobilePanel: (p: 'sidebar' | 'list' | 'chat') => void;

  // Global call state
  pendingCall: CallState | null;
  setPendingCall: (c: CallState | null) => void;

  // Unread counts
  totalUnread: number;
  setTotalUnread: (n: number) => void;
}

export const useAppStore = create<AppState>()(
  persist(
    (set) => ({
      user: null,
      token: null,
      setAuth: (user, token) => {
        localStorage.setItem('nnp_token', token);
        localStorage.setItem('nnp_user', JSON.stringify(user));
        set({ user, token });
      },
      clearAuth: () => {
        localStorage.removeItem('nnp_token');
        localStorage.removeItem('nnp_user');
        set({
          user: null,
          token: null,
          activeConvId: null,
          activeGroupId: null,
          pendingCall: null,
          viewProfile: null,
          biometricEnabled: false,
          biometricCredId: '',
          conversations: [],
          groups: [],
          totalUnread: 0,
        });
      },

      theme: 'light',
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setTheme: (t) => set({ theme: t }),

      chatAccent: 'niro',
      chatWallpaper: 'aurora',
      setChatAccent: (id) => set({ chatAccent: id }),
      setChatWallpaper: (id) => set({ chatWallpaper: id }),

      appLockPin: '',
      setAppLockPin: (pin) => set({ appLockPin: pin }),
      biometricEnabled: false,
      biometricCredId: '',
      setBiometric: (enabled, credId = '') =>
        set({ biometricEnabled: enabled, biometricCredId: enabled ? credId : '' }),

      mutedIds: [],
      toggleMuteChat: (id) =>
        set((s) => ({
          mutedIds: s.mutedIds.includes(id)
            ? s.mutedIds.filter((x) => x !== id)
            : [...s.mutedIds, id],
        })),
      lockedChatIds: [],
      toggleLockChat: (id) =>
        set((s) => ({
          lockedChatIds: s.lockedChatIds.includes(id)
            ? s.lockedChatIds.filter((x) => x !== id)
            : [...s.lockedChatIds, id],
        })),

      chatThemes: {},
      setChatTheme: (chatId, cfg) =>
        set((s) => ({
          chatThemes: { ...s.chatThemes, [chatId]: { ...s.chatThemes[chatId], ...cfg } },
        })),
      chatDensity: 'cozy',
      setChatDensity: (d) => set({ chatDensity: d }),
      fontScale: 1,
      setFontScale: (n) => set({ fontScale: Math.max(0.88, Math.min(1.22, n)) }),

      savedAccounts: [],
      saveAccount: (user, token) =>
        set((s) => ({
          savedAccounts: [
            { user, token },
            ...s.savedAccounts.filter((a) => a.user._id !== user._id),
          ].slice(0, 4),
        })),
      switchAccount: (userId) =>
        set((s) => {
          const target = s.savedAccounts.find((a) => a.user._id === userId);
          if (!target) return s;
          localStorage.setItem('nnp_token', target.token);
          localStorage.setItem('nnp_user', JSON.stringify(target.user));
          return { user: target.user, token: target.token, activeConvId: null, activeGroupId: null, conversations: [], groups: [] };
        }),
      removeSavedAccount: (userId) =>
        set((s) => ({ savedAccounts: s.savedAccounts.filter((a) => a.user._id !== userId) })),
      friendRingtones: {},
      setFriendRingtone: (friendId, tone) =>
        set((s) => ({ friendRingtones: { ...s.friendRingtones, [friendId]: tone } })),

      notificationsEnabled: true,
      soundEnabled: true,
      toggleNotifications: () => set((s) => ({ notificationsEnabled: !s.notificationsEnabled })),
      setNotificationsEnabled: (v) => set({ notificationsEnabled: v }),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),

      activeSection: 'chats',
      setActiveSection: (s) => set({ activeSection: s }),

      viewProfile: null,
      openUserProfile: (target) => set({ viewProfile: target }),
      closeUserProfile: () => set({ viewProfile: null }),

      activeConvId: null,
      activeGroupId: null,
      setActiveConv: (id) =>
        set((s) => {
          const conversations = id
            ? s.conversations.map((c) => (c._id === id ? { ...c, unreadCount: 0 } : c))
            : s.conversations;
          return {
            activeConvId: id,
            activeGroupId: null,
            conversations,
            totalUnread: computeTotalUnread(conversations, s.groups),
          };
        }),
      setActiveGroup: (id) =>
        set((s) => {
          const groups = id
            ? s.groups.map((g) => (g._id === id ? { ...g, unreadCount: 0 } : g))
            : s.groups;
          return {
            activeGroupId: id,
            activeConvId: null,
            groups,
            totalUnread: computeTotalUnread(s.conversations, groups),
          };
        }),

      conversations: [],
      setConversations: (c) => set((s) => ({ conversations: c, totalUnread: computeTotalUnread(c, s.groups) })),
      updateConversation: (c) =>
        set((s) => {
          const conversations = s.conversations.some((x) => x._id === c._id)
            ? s.conversations.map((x) => (x._id === c._id ? c : x))
            : [c, ...s.conversations];
          return { conversations, totalUnread: computeTotalUnread(conversations, s.groups) };
        }),
      addConversationMessage: (convId, msg, incrementUnread = false) =>
        set((s) => {
          const muted = s.mutedIds.includes(convId);
          const conversations = s.conversations
            .map((c) =>
              c._id === convId
                ? {
                    ...c,
                    lastMessage: msg,
                    updatedAt: msg.createdAt,
                    unreadCount: incrementUnread && !muted ? (c.unreadCount ?? 0) + 1 : c.unreadCount ?? 0,
                  }
                : c
            )
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return { conversations, totalUnread: computeTotalUnread(conversations, s.groups) };
        }),
      clearConvUnread: (convId) =>
        set((s) => {
          const conversations = s.conversations.map((c) => (c._id === convId ? { ...c, unreadCount: 0 } : c));
          return { conversations, totalUnread: computeTotalUnread(conversations, s.groups) };
        }),

      groups: [],
      setGroups: (g) => set((s) => ({ groups: g, totalUnread: computeTotalUnread(s.conversations, g) })),
      updateGroup: (g) =>
        set((s) => {
          const groups = s.groups.some((x) => x._id === g._id)
            ? s.groups.map((x) => (x._id === g._id ? g : x))
            : [g, ...s.groups];
          return { groups, totalUnread: computeTotalUnread(s.conversations, groups) };
        }),
      addGroupMessage: (groupId, msg, incrementUnread = false) =>
        set((s) => {
          const muted = s.mutedIds.includes(groupId);
          const groups = s.groups
            .map((g) =>
              g._id === groupId
                ? {
                    ...g,
                    lastMessage: msg,
                    updatedAt: msg.createdAt,
                    unreadCount: incrementUnread && !muted ? (g.unreadCount ?? 0) + 1 : g.unreadCount ?? 0,
                  }
                : g
            )
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return { groups, totalUnread: computeTotalUnread(s.conversations, groups) };
        }),
      clearGroupUnread: (groupId) =>
        set((s) => {
          const groups = s.groups.map((g) => (g._id === groupId ? { ...g, unreadCount: 0 } : g));
          return { groups, totalUnread: computeTotalUnread(s.conversations, groups) };
        }),

      mobilePanel: 'sidebar',
      setMobilePanel: (p) => set({ mobilePanel: p }),

      pendingCall: null,
      setPendingCall: (c) => set({ pendingCall: c }),

      totalUnread: 0,
      setTotalUnread: (n) => set({ totalUnread: n }),
    }),
    {
      name: 'nnp-store',
      partialize: (s) => ({
        theme: s.theme,
        chatAccent: s.chatAccent,
        chatWallpaper: s.chatWallpaper,
        appLockPin: s.appLockPin,
        biometricEnabled: s.biometricEnabled,
        biometricCredId: s.biometricCredId,
        mutedIds: s.mutedIds,
        lockedChatIds: s.lockedChatIds,
        chatThemes: s.chatThemes,
        chatDensity: s.chatDensity,
        fontScale: s.fontScale,
        savedAccounts: s.savedAccounts,
        friendRingtones: s.friendRingtones,
        notificationsEnabled: s.notificationsEnabled,
        soundEnabled: s.soundEnabled,
      }),
    }
  )
);
