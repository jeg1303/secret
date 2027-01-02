import React from 'react';
import {
  MessageCircle, CircleDashed, Phone, Users, UserPlus, Hash, User, Settings, LogOut, Sun, Moon
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { authApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';
import toast from 'react-hot-toast';
import Avatar from './Avatar';
import type { ActiveSection } from '../../types';

const NAV: { id: ActiveSection; icon: React.ReactNode; label: string }[] = [
  { id: 'chats',      icon: <MessageCircle size={19} />, label: 'Chats' },
  { id: 'status',     icon: <CircleDashed size={19} />,  label: 'Status' },
  { id: 'calls',      icon: <Phone size={19} />,         label: 'Calls' },
  { id: 'friends',    icon: <Users size={19} />,         label: 'Friends' },
  { id: 'add-friend', icon: <UserPlus size={19} />,      label: 'Add' },
  { id: 'groups',     icon: <Hash size={19} />,          label: 'Groups' },
  { id: 'profile',    icon: <User size={19} />,          label: 'Profile' },
  { id: 'settings',   icon: <Settings size={19} />,      label: 'Settings' },
];

const MOBILE_NAV: ActiveSection[] = ['chats', 'status', 'calls', 'friends', 'groups', 'settings'];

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
    const mobileItems = NAV.filter((n) => MOBILE_NAV.includes(n.id));
    return (
      <div className="ios-nav-pill flex items-center justify-around px-1.5 py-1.5 rounded-[28px]">
        {mobileItems.map(({ id, icon, label }) => {
          const badge = getBadge(id);
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              onClick={() => handleNav(id)}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[48px] py-1 rounded-[22px] transition-all duration-150 ${
                isActive
                  ? 'text-white bg-white/15 dark:bg-white/15 shadow-sm'
                  : 'text-white/50 active:scale-95'
              }`}
              style={
                isActive && theme !== 'dark'
                  ? {
                      background: 'linear-gradient(135deg, rgba(255,255,255,0.92), rgba(235,232,255,0.82))',
                      color: '#4338ca',
                      boxShadow: '0 4px 12px rgba(99,102,241,0.18)',
                    }
                  : undefined
              }
            >
              {icon}
              {badge > 0 && (
                <span className="absolute top-0.5 right-[18%] min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center bg-brand-500">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
              <span className="text-[10px] font-semibold leading-none mt-0.5">{label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full glass-sidebar w-60 flex-shrink-0">
      {/* Logo */}
      <div className="px-4 py-4 border-b border-glass">
        <div className="flex items-center gap-3">
          <img
            src="/icons/icon-192.png"
            alt="NIRO logo"
            className="w-10 h-10 rounded-xl object-cover shadow-glow-sm flex-shrink-0"
          />
          <div className="min-w-0">
            <div className="text-base font-extrabold tracking-wide text-gradient truncate">NIRO</div>
            <div className="text-[11px] text-white/40">Private messaging</div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-1">
        {NAV.map(({ id, icon, label }) => {
          const badge = getBadge(id);
          return (
            <button
              key={id}
              onClick={() => handleNav(id)}
              className={`sidebar-item ${activeSection === id ? 'active' : ''}`}
            >
              {icon}
              <span className="flex-1 text-left">{label === 'Add' ? 'Add Friend' : label}</span>
              {badge > 0 && (
                <span className="min-w-[20px] h-5 px-1.5 rounded-full text-[10px] font-bold text-white flex items-center justify-center bg-brand-500">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom */}
      <div className="px-3 py-3 border-t border-glass space-y-1">
        <button onClick={toggleTheme} className="sidebar-item">
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          {theme === 'dark' ? 'Lavender Glass' : 'Dark Glass'}
        </button>
        <button onClick={handleLogout} className="sidebar-item text-red-400 hover:bg-red-500/10 hover:text-red-300">
          <LogOut size={18} />
          Sign Out
        </button>
      </div>

      {/* User pill */}
      {user && (
        <div
          className="mx-3 mb-3 p-2.5 rounded-2xl cursor-pointer transition-colors bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.07]"
          onClick={() => handleNav('profile')}
        >
          <div className="flex items-center gap-2.5">
            <Avatar name={user.name} avatar={user.avatar} id={user._id} size="sm" online />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white/90 truncate">{user.name}</div>
              <div className="text-[10px] text-brand-400 truncate font-mono">@{user.userId}</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
