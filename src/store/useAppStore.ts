import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser, ActiveSection, Conversation, Group, Message } from '../types';
import type { CallState } from '../components/call/CallModal';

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
  addConversationMessage: (convId: string, msg: Message) => void;

  // Groups cache
  groups: Group[];
  setGroups: (g: Group[]) => void;
  updateGroup: (g: Group) => void;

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
        set({ user: null, token: null, activeConvId: null, activeGroupId: null, pendingCall: null });
      },

      theme: 'dark',
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      setTheme: (t) => set({ theme: t }),

      activeSection: 'chats',
      setActiveSection: (s) => set({ activeSection: s }),

      activeConvId: null,
      activeGroupId: null,
      setActiveConv: (id) => set({ activeConvId: id, activeGroupId: null }),
      setActiveGroup: (id) => set({ activeGroupId: id, activeConvId: null }),

      conversations: [],
      setConversations: (c) => set({ conversations: c }),
      updateConversation: (c) =>
        set((s) => ({
          conversations: s.conversations.some((x) => x._id === c._id)
            ? s.conversations.map((x) => (x._id === c._id ? c : x))
            : [c, ...s.conversations],
        })),
      addConversationMessage: (convId, msg) =>
        set((s) => ({
          conversations: s.conversations.map((c) =>
            c._id === convId ? { ...c, lastMessage: msg, updatedAt: msg.createdAt } : c
          ),
        })),

      groups: [],
      setGroups: (g) => set({ groups: g }),
      updateGroup: (g) =>
        set((s) => ({
          groups: s.groups.some((x) => x._id === g._id)
            ? s.groups.map((x) => (x._id === g._id ? g : x))
            : [g, ...s.groups],
        })),

      mobilePanel: 'sidebar',
      setMobilePanel: (p) => set({ mobilePanel: p }),

      pendingCall: null,
      setPendingCall: (c) => set({ pendingCall: c }),

      totalUnread: 0,
      setTotalUnread: (n) => set({ totalUnread: n }),
    }),
    {
      name: 'nnp-store',
      partialize: (s) => ({ theme: s.theme }),
    }
  )
);
