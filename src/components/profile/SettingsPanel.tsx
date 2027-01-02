import React, { useEffect, useState } from 'react';
import {
  Sun, Moon, LogOut, Shield, Bell, BellOff, Volume2, VolumeX, Lock, Info,
  CheckCircle2, Smartphone, KeyRound, Trash2, Send, AlertTriangle, X, User,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { authApi, getErrorMessage, usersApi } from '../../lib/api';
import { disconnectPusher } from '../../lib/pusher';
import {
  getNotificationPermission,
  isPushSubscribed,
  isPushSupported,
  playMessageSound,
  requestNotificationPermission,
  sendTestPhonePush,
  subscribeToPhonePush,
  unsubscribeFromPhonePush,
} from '../../lib/notifications';
import Spinner from '../layout/Spinner';

export default function SettingsPanel() {
  const {
    theme,
    toggleTheme,
    clearAuth,
    setActiveSection,
    notificationsEnabled,
    soundEnabled,
    toggleNotifications,
    setNotificationsEnabled,
    toggleSound,
  } = useAppStore();
  const [perm, setPerm] = useState(() => getNotificationPermission());
  const [pushOn, setPushOn] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [testingPush, setTestingPush] = useState(false);

  // Change password state
  const [showPwModal, setShowPwModal] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  // Self-delete account state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [delPassword, setDelPassword] = useState('');
  const [delConfirm, setDelConfirm] = useState('');
  const [delBusy, setDelBusy] = useState(false);

  useEffect(() => {
    isPushSubscribed().then(setPushOn);
  }, []);

  async function handleTogglePhonePush() {
    setPushBusy(true);
    try {
      if (pushOn) {
        await unsubscribeFromPhonePush();
        setPushOn(false);
        toast.success('Phone push notifications turned off');
      } else {
        const res = await subscribeToPhonePush();
        setPerm(getNotificationPermission());
        if (res.ok) {
          setPushOn(true);
          setNotificationsEnabled(true);
          toast.success('Phone notifications enabled!');
        } else {
          toast.error(res.reason || 'Could not enable phone notifications');
        }
      }
    } finally {
      setPushBusy(false);
    }
  }

  async function handleTestPush() {
    setTestingPush(true);
    try {
      if (!pushOn) {
        const sub = await subscribeToPhonePush();
        if (!sub.ok) {
          toast.error(sub.reason || 'Enable Phone Push first');
          return;
        }
        setPushOn(true);
      }
      const res = await sendTestPhonePush();
      if (res.ok) toast.success(res.message);
      else toast.error(res.message);
    } finally {
      setTestingPush(false);
    }
  }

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

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pwForm.newPassword.length < 8) return toast.error('New password must be at least 8 characters');
    if (pwForm.newPassword !== pwForm.confirmPassword) return toast.error('Passwords do not match');
    setPwSaving(true);
    try {
      await authApi.changePassword({
        currentPassword: pwForm.currentPassword || undefined,
        newPassword: pwForm.newPassword,
      });
      toast.success('Password updated!');
      setShowPwModal(false);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update password'));
    } finally {
      setPwSaving(false);
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setDelBusy(true);
    try {
      await usersApi.deleteAccount({
        password: delPassword || undefined,
        confirm: delConfirm || undefined,
      });
      await unsubscribeFromPhonePush().catch(() => {});
      disconnectPusher();
      clearAuth();
      toast.success('Your account has been deleted');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete account'));
    } finally {
      setDelBusy(false);
    }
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
        <h2 className="text-base font-bold text-white">Settings</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-4">
        {/* Phone Push Notifications */}
        <section>
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-2 px-1">Phone & Alerts</p>
          <div className="card overflow-hidden divide-y divide-white/[0.07]">
            <button
              onClick={handleTogglePhonePush}
              disabled={pushBusy}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left disabled:opacity-60"
            >
              <Smartphone size={18} className={pushOn ? 'text-emerald-400' : 'text-brand-400'} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Phone Push Alerts</div>
                <div className="text-xs text-white/45">
                  {pushOn
                    ? 'Active — alerts work even when app is closed'
                    : isPushSupported()
                    ? 'Tap to receive alerts outside the app'
                    : 'Install to Home Screen (iOS 16.4+ / Android)'}
                </div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${pushOn ? 'bg-emerald-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${pushOn ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={handleTestPush}
              disabled={testingPush}
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/5 transition-colors text-left disabled:opacity-60"
            >
              <span className="text-xs font-medium text-emerald-400 flex items-center gap-1.5">
                {testingPush ? <Spinner size={12} className="text-emerald-400" /> : <Send size={12} />}
                Send Test Phone Notification
              </span>
              <CheckCircle2 size={14} className="text-emerald-400/60" />
            </button>

            <button
              onClick={handleToggleNotifications}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              {notificationsEnabled ? <Bell size={18} className="text-brand-400" /> : <BellOff size={18} className="text-white/40" />}
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">In-App Message & Call Alerts</div>
                <div className="text-xs text-white/45">{notificationsEnabled ? 'Banner alerts active' : 'Muted'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${notificationsEnabled ? 'bg-brand-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${notificationsEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={toggleSound}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              {soundEnabled ? <Volume2 size={18} className="text-emerald-400" /> : <VolumeX size={18} className="text-white/40" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Sounds & Ringtones</div>
                <div className="text-xs text-white/45">{soundEnabled ? 'Chimes & call ringtone on' : 'Muted'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${soundEnabled ? 'bg-emerald-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${soundEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={() => { playMessageSound(); toast('Notification sound preview', { icon: '🔔' }); }}
              className="w-full flex items-center justify-between px-4 py-2.5 hover:bg-white/5 transition-colors text-left"
            >
              <span className="text-xs font-medium text-brand-400">Test sound chime</span>
              <Volume2 size={14} className="text-brand-400/70" />
            </button>
          </div>
          <p className="text-[11px] text-white/35 mt-2 px-1 leading-relaxed">
            On <b>Android</b>: Chrome → Menu → Add to Home screen → Enable Phone Push above. On <b>iPhone</b>: Safari → Share → Add to Home Screen → Open app → Enable Phone Push above.
          </p>
        </section>

        {/* Security & Account */}
        <section>
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-2 px-1">Account & Security</p>
          <div className="card overflow-hidden divide-y divide-white/[0.07]">
            <button
              onClick={() => setShowPwModal(true)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <KeyRound size={18} className="text-brand-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Change Password</div>
                <div className="text-xs text-white/45">Update your account password anytime</div>
              </div>
            </button>

            <div className="flex items-center gap-3 px-4 py-3">
              <Shield size={18} className="text-emerald-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">WebRTC Calls</div>
                <div className="text-xs text-white/45">Peer-to-peer encrypted audio/video</div>
              </div>
              <span className="text-xs bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full font-medium">On</span>
            </div>

            <div className="flex items-center gap-3 px-4 py-3">
              <Lock size={18} className="text-brand-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Private Email</div>
                <div className="text-xs text-white/45">Friends only see your @username</div>
              </div>
              <span className="text-xs bg-brand-500/15 text-brand-400 px-2 py-0.5 rounded-full font-medium">Always</span>
            </div>
          </div>
        </section>

        {/* Appearance */}
        <section>
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-2 px-1">Appearance</p>
          <div className="card overflow-hidden">
            <button onClick={toggleTheme}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left">
              {theme === 'dark' ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-indigo-500" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-white">
                  {theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Black'}
                </div>
                <div className="text-xs text-white/45">Currently: {theme === 'dark' ? 'Dark Black' : 'Light Mode'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-surface-300'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${theme === 'dark' ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>
          </div>
        </section>

        {/* Quick Profile access (helpful on mobile!) */}
        <section>
          <div className="card overflow-hidden">
            <button
              onClick={() => setActiveSection('profile')}
              className="w-full flex items-center gap-3 px-4 py-3 text-white/90 hover:bg-white/5 transition-colors"
            >
              <User size={18} className="text-brand-400" />
              <span className="text-sm font-medium">Edit Profile & @username</span>
            </button>
          </div>
        </section>

        {/* About */}
        <section>
          <div className="card overflow-hidden">
            <div className="flex items-start gap-3 px-4 py-3">
              <Info size={18} className="text-white/40 flex-shrink-0 mt-0.5" />
              <div>
                <div className="flex items-center gap-2.5">
                  <img src="/icons/icon-192.png" alt="NIRO" className="w-6 h-6 rounded-md object-cover flex-shrink-0" />
                  <div>
                    <div className="text-sm font-bold text-white">NIRO</div>
                    <div className="text-xs text-white/45">Version 3.0.0</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Danger Zone */}
        <section className="space-y-2">
          <div className="card overflow-hidden divide-y divide-white/[0.07]">
            <button onClick={handleLogout}
              className="w-full flex items-center gap-3 px-4 py-3 text-white/80 hover:bg-white/5 transition-colors">
              <LogOut size={18} />
              <span className="text-sm font-medium">Sign Out</span>
            </button>
            <button onClick={() => setShowDeleteModal(true)}
              className="w-full flex items-center gap-3 px-4 py-3 text-red-400 hover:bg-red-500/10 transition-colors">
              <Trash2 size={18} />
              <span className="text-sm font-medium">Delete My Account</span>
            </button>
          </div>
        </section>
      </div>

      {/* Change Password Modal */}
      {showPwModal && (
        <div className="fixed inset-0 z-[240] bg-black/85 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white">Change Password</h3>
              <button onClick={() => setShowPwModal(false)} className="text-white/50 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleChangePassword} className="space-y-3">
              <input
                type="password"
                className="input"
                placeholder="Current password (skip if Google account)"
                value={pwForm.currentPassword}
                onChange={(e) => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              />
              <input
                type="password"
                className="input"
                placeholder="New password (min 8 chars)"
                minLength={8}
                required
                value={pwForm.newPassword}
                onChange={(e) => setPwForm({ ...pwForm, newPassword: e.target.value })}
              />
              <input
                type="password"
                className="input"
                placeholder="Confirm new password"
                minLength={8}
                required
                value={pwForm.confirmPassword}
                onChange={(e) => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              />
              <button type="submit" disabled={pwSaving} className="btn-primary w-full flex items-center justify-center gap-2">
                {pwSaving && <Spinner size={15} className="text-white" />} Update Password
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Self-Delete Account Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-[240] bg-black/85 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5">
            <div className="flex items-center gap-2.5 mb-2 text-red-400">
              <AlertTriangle size={20} />
              <h3 className="text-base font-bold text-white">Delete Your Account?</h3>
            </div>
            <p className="text-xs text-white/55 mb-4">
              This permanently deletes your profile, chats, messages, and friendships. Enter your password (or type <b>DELETE</b> for Google accounts) to confirm.
            </p>
            <form onSubmit={handleDeleteAccount} className="space-y-3">
              <input
                type="password"
                className="input"
                placeholder="Your password (leave blank if Google)"
                value={delPassword}
                onChange={(e) => setDelPassword(e.target.value)}
              />
              {!delPassword && (
                <input
                  type="text"
                  className="input uppercase font-mono"
                  placeholder="Type DELETE to confirm"
                  value={delConfirm}
                  onChange={(e) => setDelConfirm(e.target.value)}
                />
              )}
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-white/[0.08] text-white text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={delBusy || (!delPassword && delConfirm.toUpperCase() !== 'DELETE')}
                  className="flex-1 btn-danger flex items-center justify-center gap-2 text-sm disabled:opacity-40"
                >
                  {delBusy && <Spinner size={15} className="text-white" />} Delete
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
