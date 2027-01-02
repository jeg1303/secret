import React, { useState } from 'react';
import { Sun, Moon, LogOut, Shield, Bell, BellOff, Volume2, VolumeX, Lock, Info, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { authApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';
import {
  getNotificationPermission,
  playMessageSound,
  requestNotificationPermission,
} from '../../lib/notifications';

export default function SettingsPanel() {
  const {
    theme,
    toggleTheme,
    clearAuth,
    notificationsEnabled,
    soundEnabled,
    toggleNotifications,
    setNotificationsEnabled,
    toggleSound,
  } = useAppStore();
  const [perm, setPerm] = useState(() => getNotificationPermission());

  async function handleToggleNotifications() {
    if (!notificationsEnabled && perm !== 'granted' && perm !== 'unsupported') {
      const next = await requestNotificationPermission();
      setPerm(next);
      if (next === 'granted') {
        setNotificationsEnabled(true);
        toast.success('Notifications enabled!');
      } else if (next === 'denied') {
        toast.error('Notifications blocked in browser settings');
      }
      return;
    }
    toggleNotifications();
  }

  async function handleRequestPerm() {
    const next = await requestNotificationPermission();
    setPerm(next);
    if (next === 'granted') {
      setNotificationsEnabled(true);
      toast.success('Browser notifications enabled!');
    } else if (next === 'denied') {
      toast.error('Permission denied — enable in browser site settings');
    }
  }

  function handleTestSound() {
    playMessageSound();
    toast('Notification sound preview', { icon: '🔔' });
  }

  async function handleLogout() {
    try { await authApi.logout(); } catch {}
    disconnectPusher();
    clearAuth();
    toast.success('Signed out');
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h2 className="text-base font-bold text-surface-900 dark:text-surface-50">Settings</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
        {/* Notifications & Sound */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">Notifications</p>
          <div className="card overflow-hidden divide-y divide-white/10">
            <button
              onClick={handleToggleNotifications}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              {notificationsEnabled ? <Bell size={18} className="text-brand-400" /> : <BellOff size={18} className="text-surface-400" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">
                  Message & Call Alerts
                </div>
                <div className="text-xs text-surface-400">
                  {perm === 'granted'
                    ? (notificationsEnabled ? 'Browser alerts active' : 'Muted')
                    : perm === 'denied'
                    ? 'Blocked in browser settings'
                    : perm === 'unsupported'
                    ? 'In-app alerts only'
                    : 'Click to allow browser alerts'}
                </div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${notificationsEnabled ? 'bg-brand-500' : 'bg-surface-300 dark:bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${notificationsEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            {perm === 'default' && (
              <div className="px-4 py-2.5 flex items-center justify-between gap-2 bg-brand-500/10">
                <span className="text-xs text-brand-300">Allow desktop alerts for calls & chats</span>
                <button
                  onClick={handleRequestPerm}
                  className="text-xs font-semibold px-2.5 py-1 rounded-lg bg-brand-500 hover:bg-brand-600 text-white transition-colors"
                >
                  Allow
                </button>
              </div>
            )}

            <button
              onClick={toggleSound}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              {soundEnabled ? <Volume2 size={18} className="text-emerald-400" /> : <VolumeX size={18} className="text-surface-400" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">
                  Sounds & Ringtones
                </div>
                <div className="text-xs text-surface-400">
                  {soundEnabled ? 'Chimes & call ringtone on' : 'All sounds muted'}
                </div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${soundEnabled ? 'bg-emerald-500' : 'bg-surface-300 dark:bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${soundEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={handleTestSound}
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/5 transition-colors text-left"
            >
              <span className="text-xs font-medium text-brand-400">Test notification sound</span>
              <CheckCircle2 size={14} className="text-brand-400/70" />
            </button>
          </div>
        </section>

        {/* Appearance */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">Appearance</p>
          <div className="card overflow-hidden">
            <button onClick={toggleTheme}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left">
              {theme === 'dark' ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-indigo-500" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">
                  {theme === 'dark' ? 'Switch to Light Glass' : 'Switch to Dark Glass'}
                </div>
                <div className="text-xs text-surface-400">Currently: {theme === 'dark' ? 'Dark Glass' : 'Light Glass'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-surface-300'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${theme === 'dark' ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>
          </div>
        </section>

        {/* Privacy */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">Privacy</p>
          <div className="card overflow-hidden divide-y divide-white/10">
            <div className="flex items-center gap-3 px-4 py-3">
              <Shield size={18} className="text-emerald-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">End-to-end Security</div>
                <div className="text-xs text-surface-400">Calls use peer-to-peer WebRTC</div>
              </div>
              <span className="text-xs bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full font-medium">On</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <Lock size={18} className="text-brand-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">Private Profile</div>
                <div className="text-xs text-surface-400">Your email is never shown to others</div>
              </div>
              <span className="text-xs bg-brand-500/15 text-brand-400 px-2 py-0.5 rounded-full font-medium">Always</span>
            </div>
          </div>
        </section>

        {/* About */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">About</p>
          <div className="card overflow-hidden">
            <div className="flex items-start gap-3 px-4 py-3">
              <Info size={18} className="text-surface-400 flex-shrink-0 mt-0.5" />
              <div>
                <div className="text-sm font-medium text-surface-800 dark:text-surface-100">Naanga Naalu Peru</div>
                <div className="text-xs text-surface-400 mt-0.5">Version 2.0.0 • Glass Edition</div>
                <div className="text-xs text-surface-400 mt-1">Private messaging, voice & video calls for your inner circle.</div>
              </div>
            </div>
          </div>
        </section>

        {/* Sign out */}
        <section>
          <div className="card overflow-hidden">
            <button onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 text-red-400 hover:bg-red-500/10 transition-colors">
              <LogOut size={18} />
              <span className="text-sm font-medium">Sign Out</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
