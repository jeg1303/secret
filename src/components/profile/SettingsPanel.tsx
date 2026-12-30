import React from 'react';
import { Sun, Moon, LogOut, Shield, Bell, Lock, Info } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { authApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';

export default function SettingsPanel() {
  const { theme, toggleTheme, clearAuth } = useAppStore();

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
        {/* Appearance */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">Appearance</p>
          <div className="card overflow-hidden">
            <button onClick={toggleTheme}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-surface-50 dark:hover:bg-surface-700/50 transition-colors text-left">
              {theme === 'dark' ? <Sun size={18} className="text-amber-500" /> : <Moon size={18} className="text-indigo-500" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200">
                  {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                </div>
                <div className="text-xs text-surface-400">Currently: {theme === 'dark' ? 'Dark' : 'Light'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-surface-300'} flex items-center`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${theme === 'dark' ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>
          </div>
        </section>

        {/* Privacy */}
        <section>
          <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide mb-2 px-1">Privacy</p>
          <div className="card overflow-hidden divide-y divide-surface-100 dark:divide-surface-700">
            <div className="flex items-center gap-3 px-4 py-3">
              <Shield size={18} className="text-emerald-500" />
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200">End-to-end Security</div>
                <div className="text-xs text-surface-400">Messages are secured server-side</div>
              </div>
              <span className="text-xs bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400 px-2 py-0.5 rounded-full font-medium">On</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <Lock size={18} className="text-brand-500" />
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200">Private Profile</div>
                <div className="text-xs text-surface-400">Your email is never shown to others</div>
              </div>
              <span className="text-xs bg-brand-100 dark:bg-brand-900/30 text-brand-700 dark:text-brand-400 px-2 py-0.5 rounded-full font-medium">Always</span>
            </div>
            <div className="flex items-center gap-3 px-4 py-3">
              <Bell size={18} className="text-surface-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200">Read Receipts</div>
                <div className="text-xs text-surface-400">Show when you've seen messages</div>
              </div>
              <span className="text-xs bg-surface-100 dark:bg-surface-700 text-surface-600 dark:text-surface-400 px-2 py-0.5 rounded-full font-medium">On</span>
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
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200">Naanga Naalu Peru</div>
                <div className="text-xs text-surface-400 mt-0.5">Version 1.0.0</div>
                <div className="text-xs text-surface-400 mt-1">Private messaging for your inner circle. No public feeds, no ads, no nonsense.</div>
              </div>
            </div>
          </div>
        </section>

        {/* Sign out */}
        <section>
          <div className="card overflow-hidden">
            <button onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors">
              <LogOut size={18} />
              <span className="text-sm font-medium">Sign Out</span>
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
