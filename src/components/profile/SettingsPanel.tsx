import React, { useEffect, useState } from 'react';
import {
  Sun, Moon, LogOut, Shield, Bell, BellOff, Volume2, VolumeX, Lock, Info,
  CheckCircle2, Smartphone, KeyRound, Trash2, Send, AlertTriangle, X, User,
  Palette, EyeOff, Ban, Star, Fingerprint, Download, Users, Laptop, Sliders,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import api, { authApi, getErrorMessage, usersApi } from '../../lib/api';
import { CHAT_ACCENTS, CHAT_WALLPAPERS } from '../../lib/themes';
import {
  getBiometricLabel,
  isBiometricAvailable,
  registerBiometric,
  verifyBiometric,
} from '../../lib/biometrics';
import { disconnectPusher } from '../../lib/pusher';
import Avatar from '../layout/Avatar';
import GlassSheet from '../layout/GlassSheet';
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
    user,
    token,
    setAuth,
    theme,
    toggleTheme,
    chatAccent,
    chatWallpaper,
    setChatAccent,
    setChatWallpaper,
    appLockPin,
    setAppLockPin,
    biometricEnabled,
    biometricCredId,
    setBiometric,
    chatDensity,
    setChatDensity,
    fontScale,
    setFontScale,
    savedAccounts,
    saveAccount,
    switchAccount,
    removeSavedAccount,
    clearAuth,
    setActiveSection,
    setActiveConv,
    setActiveGroup,
    setMobilePanel,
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

  // Privacy / Security / Starred / Blocked states
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [bioAvailable, setBioAvailable] = useState(false);
  const [bioBusy, setBioBusy] = useState(false);
  const bioLabel = getBiometricLabel();
  const [showBlocked, setShowBlocked] = useState(false);
  const [blockedList, setBlockedList] = useState<{ _id: string; userId: string; name: string; avatar: string }[]>([]);
  const [showStarred, setShowStarred] = useState(false);
  const [starredList, setStarredList] = useState<{ _id: string; conversationId: string; convType: 'conversation' | 'group'; content: string; type: string; fileName?: string; senderName: string; createdAt: string }[]>([]);
  const [showDevices, setShowDevices] = useState(false);
  const [devices, setDevices] = useState<{ id: string; device_label: string; last_active_at: string }[]>([]);
  const [showAccounts, setShowAccounts] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [privacyBusy, setPrivacyBusy] = useState(false);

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
    isBiometricAvailable().then(setBioAvailable);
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

  async function togglePrivacy(field: 'hideOnline' | 'hideReadReceipts') {
    if (!user || !token || privacyBusy) return;
    setPrivacyBusy(true);
    const nextVal = !Boolean(user[field]);
    try {
      const r = await usersApi.updateProfileJson({ [field]: nextVal });
      setAuth({ ...user, ...r.data, token }, token);
      toast.success(
        field === 'hideOnline'
          ? nextVal ? 'Online status & last seen hidden' : 'Online status visible'
          : nextVal ? 'Read receipts hidden' : 'Read receipts enabled'
      );
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not update privacy setting'));
    } finally {
      setPrivacyBusy(false);
    }
  }

  async function openBlockedModal() {
    setShowBlocked(true);
    try {
      const r = await api.get('/users/blocks');
      setBlockedList(r.data.blocks || []);
    } catch {
      toast.error('Failed to load blocked users');
    }
  }

  async function unblockUser(targetId: string, username: string) {
    try {
      await api.post('/users/block', { targetId, action: 'unblock' });
      setBlockedList((prev) => prev.filter((b) => b._id !== targetId));
      toast.success(`Unblocked @${username}`);
    } catch {
      toast.error('Could not unblock');
    }
  }

  async function openStarredModal() {
    setShowStarred(true);
    try {
      const r = await api.get('/messages/starred');
      setStarredList(r.data.items || []);
    } catch {
      toast.error('Failed to load starred messages');
    }
  }

  async function openDevicesModal() {
    setShowDevices(true);
    try {
      const r = await api.get('/sessions');
      setDevices(r.data.sessions || []);
    } catch {
      toast.error('Failed to load devices');
    }
  }

  async function revokeDevice(id: string) {
    try {
      await api.delete(`/sessions/${id}`);
      setDevices((prev) => prev.filter((d) => d.id !== id));
      toast.success('Device signed out remotely');
    } catch {
      toast.error('Could not revoke device');
    }
  }

  async function handleExportBackup() {
    setExporting(true);
    try {
      const r = await api.get('/export');
      const blob = new Blob([JSON.stringify(r.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `niro-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Chat backup exported!');
    } catch {
      toast.error('Backup export failed');
    } finally {
      setExporting(false);
    }
  }

  function savePin(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{4}$/.test(pinInput)) {
      toast.error('PIN must be exactly 4 digits');
      return;
    }
    setAppLockPin(pinInput);
    setPinInput('');
    setShowPinModal(false);
    toast.success('4-digit App Lock PIN enabled!');
  }

  async function handleToggleBiometric() {
    if (!user || bioBusy) return;
    setBioBusy(true);
    try {
      if (biometricEnabled) {
        if (biometricCredId) {
          const check = await verifyBiometric(biometricCredId);
          if (!check.ok && !check.unavailable) {
            toast.error(check.reason || 'Biometric verification cancelled');
            return;
          }
        }
        setBiometric(false, '');
        toast.success(`${bioLabel} unlock turned off`);
      } else {
        const res = await registerBiometric({ _id: user._id, userId: user.userId, name: user.name });
        if (res.ok && res.credentialId) {
          setBiometric(true, res.credentialId);
          toast.success(
            appLockPin
              ? `${bioLabel} enabled!`
              : `${bioLabel} enabled! Tip: set a 4-digit PIN too as backup.`
          );
        } else {
          toast.error(res.reason || 'Could not enable biometrics');
        }
      }
    } finally {
      setBioBusy(false);
    }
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
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-2 px-1">Privacy & Security</p>
          <div className="card overflow-hidden divide-y divide-white/[0.07]">
            <button
              onClick={() => togglePrivacy('hideOnline')}
              disabled={privacyBusy}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <EyeOff size={18} className="text-brand-400" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Hide Online & Last Seen</div>
                <div className="text-xs text-white/45">{user?.hideOnline ? 'Hidden from others' : 'Visible to friends'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${user?.hideOnline ? 'bg-brand-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${user?.hideOnline ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={() => togglePrivacy('hideReadReceipts')}
              disabled={privacyBusy}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <CheckCircle2 size={18} className="text-sky-400" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Hide Read Receipts</div>
                <div className="text-xs text-white/45">{user?.hideReadReceipts ? 'Others won’t see blue ticks' : 'Blue ticks enabled'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${user?.hideReadReceipts ? 'bg-sky-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${user?.hideReadReceipts ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={handleToggleBiometric}
              disabled={bioBusy}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left disabled:opacity-60"
            >
              <Fingerprint size={18} className={biometricEnabled ? 'text-emerald-400' : 'text-brand-400'} />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-white">Fingerprint & Face Unlock</div>
                <div className="text-xs text-white/45 truncate">
                  {biometricEnabled
                    ? `Active — ${bioLabel}`
                    : bioAvailable
                    ? `Tap to set up ${bioLabel}`
                    : 'Not supported on this device/browser'}
                </div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${biometricEnabled ? 'bg-emerald-500' : 'bg-white/15'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${biometricEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <button
              onClick={() => { setPinInput(''); setShowPinModal(true); }}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Lock size={18} className={appLockPin ? 'text-emerald-400' : 'text-brand-400'} />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">App Lock (4-digit PIN)</div>
                <div className="text-xs text-white/45">
                  {appLockPin
                    ? biometricEnabled
                      ? 'Backup PIN enabled — tap to change or turn off'
                      : 'Enabled — tap to change or disable'
                    : biometricEnabled
                    ? 'Optional backup if biometrics fail'
                    : 'Protect NIRO with a PIN'}
                </div>
              </div>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${appLockPin ? 'bg-emerald-500/15 text-emerald-400' : 'bg-white/10 text-white/45'}`}>
                {appLockPin ? 'On' : 'Off'}
              </span>
            </button>

            <button
              onClick={openBlockedModal}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Ban size={18} className="text-red-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Blocked Users</div>
                <div className="text-xs text-white/45">Manage users you blocked</div>
              </div>
            </button>

            <button
              onClick={openStarredModal}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Star size={18} className="text-amber-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Starred Messages</div>
                <div className="text-xs text-white/45">View saved important messages</div>
              </div>
            </button>

            <button
              onClick={openDevicesModal}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Laptop size={18} className="text-cyan-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Active Devices</div>
                <div className="text-xs text-white/45">View & remotely sign out sessions</div>
              </div>
            </button>

            <button
              onClick={() => setShowAccounts(true)}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Users size={18} className="text-pink-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Switch Account</div>
                <div className="text-xs text-white/45">{savedAccounts.length} saved account(s) on this device</div>
              </div>
            </button>

            <button
              onClick={handleExportBackup}
              disabled={exporting}
              className="w-full flex items-center gap-3 px-4 py-3 hover:bg-white/5 transition-colors text-left"
            >
              <Download size={18} className="text-emerald-400" />
              <div className="flex-1">
                <div className="text-sm font-medium text-white">Export Chat Backup (JSON)</div>
                <div className="text-xs text-white/45">{exporting ? 'Preparing backup…' : 'Download messages, notes & profile'}</div>
              </div>
            </button>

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
          </div>
        </section>

        {/* Appearance & Chat Customization */}
        <section>
          <p className="text-xs font-semibold text-white/40 uppercase tracking-wide mb-2 px-1">Chat Theme & Wallpaper</p>
          <div className="card p-3.5 space-y-3.5">
            <button onClick={toggleTheme}
              className="w-full flex items-center gap-3 pb-3 border-b border-white/[0.07] text-left">
              {theme === 'dark' ? <Sun size={18} className="text-amber-400" /> : <Moon size={18} className="text-indigo-500" />}
              <div className="flex-1">
                <div className="text-sm font-medium text-white">
                  {theme === 'dark' ? 'Switch to Lavender Glass' : 'Switch to Dark Glass'}
                </div>
                <div className="text-xs text-white/45">Currently: {theme === 'dark' ? 'Dark Glass' : 'Lavender Glass'}</div>
              </div>
              <div className={`w-10 h-5 rounded-full transition-colors ${theme === 'dark' ? 'bg-brand-500' : 'bg-surface-300'} flex items-center flex-shrink-0`}>
                <div className={`w-4 h-4 bg-white rounded-full shadow transition-transform mx-0.5 ${theme === 'dark' ? 'translate-x-5' : 'translate-x-0'}`} />
              </div>
            </button>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white/70 mb-2">
                <Palette size={13} className="text-brand-400" /> Accent Color
              </div>
              <div className="grid grid-cols-3 gap-2">
                {CHAT_ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => { setChatAccent(a.id); toast.success(`Theme: ${a.label}`); }}
                    className={`p-2 rounded-xl border text-[11px] font-semibold flex flex-col items-center gap-1.5 transition-all ${
                      chatAccent === a.id ? 'border-white/70 bg-white/10 text-white' : 'border-white/10 text-white/60 hover:border-white/25'
                    }`}
                  >
                    <span className="w-full h-5 rounded-lg" style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }} />
                    {a.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white/70 mb-2">
                <Sliders size={13} className="text-cyan-400" /> Display Density & Text Size ({Math.round(fontScale * 100)}%)
              </div>
              <div className="flex gap-1.5 mb-2.5">
                {(['cozy', 'compact'] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setChatDensity(d)}
                    className={`flex-1 py-1.5 rounded-full text-xs font-semibold capitalize border ${chatDensity === d ? 'border-brand-400 bg-brand-500/20 text-white' : 'border-white/10 text-white/60'}`}
                  >
                    {d}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0.9}
                max={1.2}
                step={0.05}
                value={fontScale}
                onChange={(e) => setFontScale(Number(e.target.value))}
                className="w-full accent-violet-500"
              />
            </div>

            <div>
              <div className="text-xs font-semibold text-white/70 mb-2">Chat Wallpaper</div>
              <div className="grid grid-cols-3 gap-2">
                {CHAT_WALLPAPERS.map((wp) => (
                  <button
                    key={wp.id}
                    onClick={() => { setChatWallpaper(wp.id); toast.success(`Wallpaper: ${wp.label}`); }}
                    className={`p-1.5 rounded-xl border text-[10px] font-semibold flex flex-col items-center gap-1.5 transition-all ${
                      chatWallpaper === wp.id ? 'border-white/70 bg-white/10 text-white' : 'border-white/10 text-white/60 hover:border-white/25'
                    }`}
                  >
                    <span
                      className="w-full h-8 rounded-lg border border-white/10"
                      style={{
                        background: theme === 'dark' ? wp.cssDark : wp.cssLight,
                        backgroundSize: wp.id === 'grid' ? '10px 10px' : 'cover',
                      }}
                    />
                    {wp.label}
                  </button>
                ))}
              </div>
            </div>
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
                    <div className="text-xs text-white/45">Version 5.0.0 — Liquid Glass Edition</div>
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

      {/* Active Devices Sheet */}
      <GlassSheet open={showDevices} onClose={() => setShowDevices(false)} title="Active Devices" subtitle="Revoke any session remotely">
        <div className="p-4 space-y-2">
          {devices.length === 0 ? (
            <p className="text-center text-xs text-white/45 py-8">Current browser session active.</p>
          ) : devices.map((d) => (
            <div key={d.id} className="flex items-center gap-3 p-3 rounded-2xl bg-white/[0.05] border border-white/10">
              <Laptop size={17} className="text-cyan-400 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">{d.device_label}</p>
                <p className="text-[10px] text-white/45">Active {new Date(d.last_active_at).toLocaleString()}</p>
              </div>
              <button onClick={() => revokeDevice(d.id)} className="px-2.5 py-1 rounded-full bg-red-500/15 text-red-400 text-[10px] font-semibold">
                Sign out
              </button>
            </div>
          ))}
        </div>
      </GlassSheet>

      {/* Multi-Account Quick Switch Sheet */}
      <GlassSheet open={showAccounts} onClose={() => setShowAccounts(false)} title="Switch Account">
        <div className="p-4 space-y-2.5">
          {user && token && (
            <button
              onClick={() => { saveAccount(user, token); toast.success('Current account saved for quick switching!'); }}
              className="w-full btn-primary text-xs py-2.5"
            >
              Save @{user.userId} for Quick Switch
            </button>
          )}
          {savedAccounts.map((acc) => (
            <div key={acc.user._id} className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-white/[0.05] border border-white/10">
              <Avatar name={acc.user.name} avatar={acc.user.avatar} id={acc.user._id} size="xs" />
              <div className="flex-1 min-w-0">
                <p className="text-xs font-semibold text-white truncate">{acc.user.name}</p>
                <p className="text-[10px] text-brand-400">@{acc.user.userId}</p>
              </div>
              {acc.user._id !== user?._id ? (
                <button
                  onClick={() => { switchAccount(acc.user._id); setShowAccounts(false); toast.success(`Switched to @${acc.user.userId}`); }}
                  className="px-2.5 py-1 rounded-full bg-brand-600 text-white text-[10px] font-semibold"
                >
                  Switch
                </button>
              ) : (
                <span className="text-[10px] text-emerald-400 font-semibold px-2">Active</span>
              )}
              <button onClick={() => removeSavedAccount(acc.user._id)} className="text-white/40 hover:text-red-400 p-1"><X size={13} /></button>
            </div>
          ))}
        </div>
      </GlassSheet>

      {/* App Lock 4-digit PIN Modal */}
      {showPinModal && (
        <div className="fixed inset-0 z-[240] bg-black/85 flex items-center justify-center p-4" onClick={() => setShowPinModal(false)}>
          <div className="card w-full max-w-sm p-5" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-white flex items-center gap-2"><Lock size={16} className="text-brand-400" /> App Lock PIN</h3>
              <button onClick={() => setShowPinModal(false)} className="text-white/50 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={savePin} className="space-y-3">
              <input
                type="password"
                inputMode="numeric"
                maxLength={4}
                className="input text-center text-2xl tracking-[0.5em] font-mono"
                placeholder="••••"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                required
              />
              <div className="flex gap-2">
                {appLockPin && (
                  <button
                    type="button"
                    onClick={() => { setAppLockPin(''); setShowPinModal(false); toast.success('App Lock disabled'); }}
                    className="flex-1 py-2.5 rounded-xl bg-red-500/15 text-red-400 text-xs font-semibold"
                  >
                    Turn Off
                  </button>
                )}
                <button type="submit" className="flex-1 btn-primary text-xs">
                  {appLockPin ? 'Change PIN' : 'Enable PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Blocked Users Modal */}
      {showBlocked && (
        <div className="fixed inset-0 z-[240] bg-black/85 flex items-center justify-center p-4" onClick={() => setShowBlocked(false)}>
          <div className="card w-full max-w-sm max-h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Ban size={15} className="text-red-400" /> Blocked Users</h3>
              <button onClick={() => setShowBlocked(false)} className="text-white/50 hover:text-white"><X size={16} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {blockedList.length === 0 ? (
                <p className="text-center text-xs text-white/40 py-8">No blocked users</p>
              ) : blockedList.map((b) => (
                <div key={b._id} className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04]">
                  <Avatar name={b.name} avatar={b.avatar} id={b._id} size="xs" />
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-white truncate">{b.name}</p>
                    <p className="text-[10px] font-mono text-white/45">@{b.userId}</p>
                  </div>
                  <button
                    onClick={() => unblockUser(b._id, b.userId)}
                    className="px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-400 text-[11px] font-semibold"
                  >
                    Unblock
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Starred Messages Modal */}
      {showStarred && (
        <div className="fixed inset-0 z-[240] bg-black/85 flex items-center justify-center p-4" onClick={() => setShowStarred(false)}>
          <div className="card w-full max-w-sm max-h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Star size={15} className="text-amber-400" /> Starred Messages</h3>
              <button onClick={() => setShowStarred(false)} className="text-white/50 hover:text-white"><X size={16} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              {starredList.length === 0 ? (
                <p className="text-center text-xs text-white/40 py-8">No starred messages yet</p>
              ) : starredList.map((m) => (
                <button
                  key={m._id}
                  onClick={() => {
                    if (m.convType === 'group') {
                      setActiveSection('groups');
                      setActiveGroup(m.conversationId);
                    } else {
                      setActiveSection('chats');
                      setActiveConv(m.conversationId);
                    }
                    setMobilePanel('chat');
                    setShowStarred(false);
                  }}
                  className="w-full text-left p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09]"
                >
                  <div className="flex justify-between text-[10px] text-white/45 mb-0.5">
                    <span className="font-semibold text-brand-400">{m.senderName}</span>
                    <span>{new Date(m.createdAt).toLocaleDateString()}</span>
                  </div>
                  <p className="text-xs text-white/85 truncate">{m.content || (m.type === 'image' ? '📷 Photo' : `📎 ${m.fileName || 'File'}`)}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
