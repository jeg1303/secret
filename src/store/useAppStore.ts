import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser, ActiveSection, Conversation, Group, Message } from '../types';
import type { CallState } from '../components/call/CallModal';

function computeTotalUnread(conversations: Conversation[], groups: Group[]): number {
  const convSum = conversations.reduce((acc, c) => acc + (c.unreadCount ?? 0), 0);
  const groupSum = groups.reduce((acc, g) => acc + (g.unreadCount ?? 0), 0);
  return convSum + groupSum;
}

interface AppState {
  // Auth
  user: AuthUser | null;
  token: string | null;
  setAuth: (user: AuthUser, token: string) => void;
  clearAuth: () => void;

  // Theme
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  setTheme: (t: 'light' | 'dark') => void;

  // Notifications & Sounds
  notificationsEnabled: boolean;
  soundEnabled: boolean;
  toggleNotifications: () => void;
  setNotificationsEnabled: (v: boolean) => void;
  toggleSound: () => void;

  // Navigation
  activeSection: ActiveSection;
  setActiveSection: (s: ActiveSection) => void;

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

  // Global call state — ChatWindow writes, App.tsx reads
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
          conversations: [],
          groups: [],
          totalUnread: 0,
        });
      },

      theme: 'dark',
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setTheme: (t) => set({ theme: t }),

      notificationsEnabled: true,
      soundEnabled: true,
      toggleNotifications: () => set((s) => ({ notificationsEnabled: !s.notificationsEnabled })),
      setNotificationsEnabled: (v) => set({ notificationsEnabled: v }),
      toggleSound: () => set((s) => ({ soundEnabled: !s.soundEnabled })),

      activeSection: 'chats',
      setActiveSection: (s) => set({ activeSection: s }),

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
      setConversations: (c) =>
        set((s) => ({
          conversations: c,
          totalUnread: computeTotalUnread(c, s.groups),
        })),
      updateConversation: (c) =>
        set((s) => {
          const conversations = s.conversations.some((x) => x._id === c._id)
            ? s.conversations.map((x) => (x._id === c._id ? c : x))
            : [c, ...s.conversations];
          return {
            conversations,
            totalUnread: computeTotalUnread(conversations, s.groups),
          };
        }),
      addConversationMessage: (convId, msg, incrementUnread = false) =>
        set((s) => {
          const conversations = s.conversations
            .map((c) =>
              c._id === convId
                ? {
                    ...c,
                    lastMessage: msg,
                    updatedAt: msg.createdAt,
                    unreadCount: incrementUnread ? (c.unreadCount ?? 0) + 1 : c.unreadCount ?? 0,
                  }
                : c
            )
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return {
            conversations,
            totalUnread: computeTotalUnread(conversations, s.groups),
          };
        }),
      clearConvUnread: (convId) =>
        set((s) => {
          const conversations = s.conversations.map((c) =>
            c._id === convId ? { ...c, unreadCount: 0 } : c
          );
          return {
            conversations,
            totalUnread: computeTotalUnread(conversations, s.groups),
          };
        }),

      groups: [],
      setGroups: (g) =>
        set((s) => ({
          groups: g,
          totalUnread: computeTotalUnread(s.conversations, g),
        })),
      updateGroup: (g) =>
        set((s) => {
          const groups = s.groups.some((x) => x._id === g._id)
            ? s.groups.map((x) => (x._id === g._id ? g : x))
            : [g, ...s.groups];
          return {
            groups,
            totalUnread: computeTotalUnread(s.conversations, groups),
          };
        }),
      addGroupMessage: (groupId, msg, incrementUnread = false) =>
        set((s) => {
          const groups = s.groups
            .map((g) =>
              g._id === groupId
                ? {
                    ...g,
                    lastMessage: msg,
                    updatedAt: msg.createdAt,
                    unreadCount: incrementUnread ? (g.unreadCount ?? 0) + 1 : g.unreadCount ?? 0,
                  }
                : g
            )
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          return {
            groups,
            totalUnread: computeTotalUnread(s.conversations, groups),
          };
        }),
      clearGroupUnread: (groupId) =>
        set((s) => {
          const groups = s.groups.map((g) =>
            g._id === groupId ? { ...g, unreadCount: 0 } : g
          );
          return {
            groups,
            totalUnread: computeTotalUnread(s.conversations, groups),
          };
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
        notificationsEnabled: s.notificationsEnabled,
        soundEnabled: s.soundEnabled,
      }),
    }
  )
);
