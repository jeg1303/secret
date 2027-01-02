import React from 'react';
import {
  MessageCircle, Users, UserPlus, Hash, User, Settings, LogOut, Sun, Moon
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { authApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';
import toast from 'react-hot-toast';
import Avatar from './Avatar';
import type { ActiveSection } from '../../types';

const NAV: { id: ActiveSection; icon: React.ReactNode; label: string }[] = [
  { id: 'chats',       icon: <MessageCircle size={20} />, label: 'Chats' },
  { id: 'friends',     icon: <Users size={20} />,         label: 'Friends' },
  { id: 'add-friend',  icon: <UserPlus size={20} />,      label: 'Add Friend' },
  { id: 'groups',      icon: <Hash size={20} />,          label: 'Groups' },
  { id: 'profile',     icon: <User size={20} />,          label: 'Profile' },
  { id: 'settings',    icon: <Settings size={20} />,      label: 'Settings' },
];

interface SidebarProps {
  compact?: boolean;
}

export default function Sidebar({ compact = false }: SidebarProps) {
  const {
    user, activeSection, setActiveSection, theme, toggleTheme, clearAuth, setMobilePanel,
    conversations, groups,
  } = useAppStore();
  const chatUnread = conversations.reduce((a, c) => a + (c.unreadCount ?? 0), 0);
  const groupUnread = groups.reduce((a, g) => a + (g.unreadCount ?? 0), 0);
  const getBadge = (id: ActiveSection) =>
    id === 'chats' ? chatUnread : id === 'groups' ? groupUnread : 0;

  async function handleLogout() {
    try { await authApi.logout(); } catch {}
    disconnectPusher();
    clearAuth();
    toast.success('Signed out');
  }

  function handleNav(id: ActiveSection) {
    setActiveSection(id);
    if (!compact) return;
    setMobilePanel('list');
  }

  if (compact) {
    // Mobile bottom bar
    return (
      <div className="flex items-center justify-around px-2 py-1 glass-bar border-t border-glass safe-area-inset-bottom">
        {NAV.slice(0, 5).map(({ id, icon, label }) => {
          const badge = getBadge(id);
          return (
            <button
              key={id}
              onClick={() => handleNav(id)}
              className={`relative flex flex-col items-center gap-0.5 p-2 rounded-xl transition-all ${
                activeSection === id
                  ? 'text-brand-400'
                  : 'text-surface-400 hover:text-surface-600 dark:hover:text-surface-300'
              }`}
            >
              {icon}
              {badge > 0 && (
                <span className="absolute top-1 right-1.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center bg-gradient-to-br from-brand-500 to-violet-500 shadow">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
              <span className="text-[10px] font-medium">{label}</span>
            </button>
          );
        })}
        <button
          onClick={() => handleNav('settings')}
          className={`flex flex-col items-center gap-0.5 p-2 rounded-xl transition-all ${
            activeSection === 'settings'
              ? 'text-brand-500'
              : 'text-surface-400 hover:text-surface-600 dark:hover:text-surface-300'
          }`}
        >
          <Settings size={20} />
          <span className="text-[10px] font-medium">Settings</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full glass-sidebar w-64 flex-shrink-0">
      {/* Logo */}
      <div className="px-5 py-5 border-b border-glass">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl flex items-center justify-center glow-brand"
            style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
            <MessageCircle size={18} className="text-white" />
          </div>
          <div>
            <div className="text-sm font-bold text-gradient">Naanga Naalu Peru</div>
            <div className="text-[11px] text-surface-500">Private messaging</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV.map(({ id, icon, label }) => {
          const badge = getBadge(id);
          return (
            <button
              key={id}
              onClick={() => handleNav(id)}
              className={`sidebar-item ${activeSection === id ? 'active' : ''}`}
            >
              {icon}
              <span className="flex-1 text-left">{label}</span>
              {badge > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold text-white flex items-center justify-center bg-gradient-to-br from-brand-500 to-violet-500 shadow-glow-sm">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom */}
      <div className="px-3 py-4 border-t border-glass space-y-1">
        <button onClick={toggleTheme} className="sidebar-item">
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
        </button>
        <button onClick={handleLogout} className="sidebar-item" style={{ color: '#f87171' }}>
          <LogOut size={18} />
          Sign Out
        </button>
      </div>

      {/* User pill */}
      {user && (
        <div
          className="mx-3 mb-4 p-3 rounded-2xl cursor-pointer transition-all"
          style={{ background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.15)' }}
          onClick={() => handleNav('profile')}
        >
          <div className="flex items-center gap-3">
            <Avatar name={user.name} avatar={user.avatar} id={user._id} size="sm" online={true} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-white/90 truncate">{user.name}</div>
              <div className="text-xs text-surface-400 truncate">{user.userId}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
