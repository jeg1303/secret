import React from 'react';
import {
  MessageCircle, Phone, Users, UserPlus, Hash, User, Settings, LogOut, Sun, Moon, ShieldCheck
} from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import { authApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';
import toast from 'react-hot-toast';
import Avatar from './Avatar';
import type { ActiveSection } from '../../types';

const NAV: { id: ActiveSection; icon: React.ReactNode; label: string }[] = [
  { id: 'chats',      icon: <MessageCircle size={19} />, label: 'Chats' },
  { id: 'calls',      icon: <Phone size={19} />,         label: 'Calls' },
  { id: 'friends',    icon: <Users size={19} />,         label: 'Friends' },
  { id: 'add-friend', icon: <UserPlus size={19} />,      label: 'Add' },
  { id: 'groups',     icon: <Hash size={19} />,          label: 'Groups' },
  { id: 'profile',    icon: <User size={19} />,          label: 'Profile' },
  { id: 'settings',   icon: <Settings size={19} />,      label: 'Settings' },
];

const MOBILE_NAV: ActiveSection[] = ['chats', 'calls', 'friends', 'add-friend', 'groups', 'settings'];

interface SidebarProps {
  compact?: boolean;
  onOpenAdmin?: () => void;
}

export default function Sidebar({ compact = false, onOpenAdmin }: SidebarProps) {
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
      <div
        className="flex items-center justify-around px-1 pt-1.5 glass-bar border-t border-glass flex-shrink-0"
        style={{ paddingBottom: 'max(0.45rem, env(safe-area-inset-bottom))' }}
      >
        {mobileItems.map(({ id, icon, label }) => {
          const badge = getBadge(id);
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              onClick={() => handleNav(id)}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[46px] py-1 rounded-xl transition-colors ${
                isActive ? 'text-white bg-white/10' : 'text-white/45 active:bg-white/5'
              }`}
            >
              {icon}
              {badge > 0 && (
                <span className="absolute top-0.5 right-[18%] min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold text-white flex items-center justify-center bg-brand-500">
                  {badge > 99 ? '99+' : badge}
                </span>
              )}
              <span className="text-[10px] font-medium leading-none mt-0.5">{label}</span>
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
          <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-gradient-to-br from-brand-500 to-violet-600 shadow-glow-sm">
            <MessageCircle size={18} className="text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-gradient truncate">Naanga Naalu Peru</div>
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
        {onOpenAdmin && (
          <button onClick={onOpenAdmin} className="sidebar-item">
            <ShieldCheck size={19} className="text-emerald-400" />
            <span className="flex-1 text-left">Admin Panel</span>
          </button>
        )}
      </nav>

      {/* Bottom */}
      <div className="px-3 py-3 border-t border-glass space-y-1">
        <button onClick={toggleTheme} className="sidebar-item">
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          {theme === 'dark' ? 'Light Mode' : 'Dark Black'}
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
