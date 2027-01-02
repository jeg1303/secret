import React, { useState, useRef } from 'react';
import { Copy, Check, Edit3, Camera, Save, X, AtSign, Music, Sparkles, Bell } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { getErrorMessage, usersApi } from '../../lib/api';
import { prepareFileForUpload } from '../../lib/fileUpload';
import { STATUS_SONGS } from '../../lib/statusSongs';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { AuthUser } from '../../types';

const FRAMES = [
  { id: 'none', label: 'None', css: '' },
  { id: 'aurora', label: 'Aurora', css: 'bg-gradient-to-tr from-cyan-400 via-violet-500 to-pink-400 p-1' },
  { id: 'gold', label: 'Gold', css: 'bg-gradient-to-tr from-amber-300 via-yellow-500 to-orange-500 p-1' },
  { id: 'cyber', label: 'Emerald', css: 'bg-gradient-to-tr from-emerald-400 to-teal-500 p-1' },
];
const MOOD_EMOJIS = ['🎧', '📚', '💼', '☕', '🚀', '😎', '💤', '🎮', '❤️', ''];

export default function ProfilePanel() {
  const { user, setAuth, token } = useAppStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [username, setUsername] = useState(user?.userId ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [moodEmoji, setMoodEmoji] = useState(user?.moodEmoji ?? '');
  const [moodText, setMoodText] = useState(user?.moodText ?? '');
  const [anthemSongId, setAnthemSongId] = useState(user?.anthemSongId ?? '');
  const [avatarFrame, setAvatarFrame] = useState(user?.avatarFrame ?? 'none');
  const [customRingtone, setCustomRingtone] = useState(user?.customRingtone ?? 'default');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleSave() {
    setSaving(true);
    try {
      const chosenSong = STATUS_SONGS.find((s) => s.id === anthemSongId);
      const r = await usersApi.updateProfileJson({
        name: name.trim(),
        username: username.trim().replace(/^@+/, '').toLowerCase(),
        bio: bio.trim(),
        moodEmoji,
        moodText: moodText.trim(),
        anthemSongId,
        anthemTitle: chosenSong ? `${chosenSong.title} • ${chosenSong.artist}` : '',
        avatarFrame,
        customRingtone,
      });
      const updated = { ...user, ...r.data } as AuthUser;
      setAuth(updated, token!);
      toast.success('Profile updated!');
      setEditing(false);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Update failed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const prepared = await prepareFileForUpload(file);
      const r = await usersApi.updateProfile({ avatar: prepared.file });
      const updated = { ...user, ...r.data } as AuthUser;
      setAuth(updated, token!);
      toast.success('Photo updated!');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Upload failed'));
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  }

  function copyUsername() {
    navigator.clipboard?.writeText(user?.userId ?? '');
    setCopied(true);
    toast.success('Username copied!');
    setTimeout(() => setCopied(false), 2000);
  }

  if (!user) return null;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h2 className="text-base font-bold text-surface-900 dark:text-surface-50">Profile</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-5">
        {/* Avatar section */}
        <div className="flex flex-col items-center pt-3">
          <div className="relative">
            <div className={`rounded-full ${FRAMES.find((f) => f.id === (user.avatarFrame || 'none'))?.css || ''}`}>
              <Avatar name={user.name} avatar={user.avatar} id={user._id} size="xl" />
            </div>
            <button
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-1 right-1 w-8 h-8 bg-brand-500 text-white rounded-full flex items-center justify-center shadow-glow-sm hover:bg-brand-600 transition-colors"
            >
              <Camera size={14} />
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
          </div>
          <h3 className="mt-3 text-lg font-bold text-white">{user.name}</h3>
          <p className="text-xs font-mono text-brand-400">@{user.userId}</p>
          {(user.moodEmoji || user.moodText) && (
            <span className="mt-1.5 px-3 py-1 rounded-full glass-pill-btn text-xs text-white/85 flex items-center gap-1">
              <span>{user.moodEmoji}</span> {user.moodText}
            </span>
          )}
          {user.anthemTitle && (
            <span className="mt-1 text-[11px] text-brand-400 flex items-center gap-1">
              <Music size={11} /> {user.anthemTitle}
            </span>
          )}
          {user.bio && (
            <p className="text-sm text-white/55 text-center mt-1 max-w-[220px]">{user.bio}</p>
          )}
        </div>

        {/* Unique Username */}
        <div className="card p-4">
          <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-2">Your Unique Username</label>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-sm font-mono text-brand-300 bg-white/[0.05] border border-white/[0.08] px-3 py-2 rounded-xl truncate">
              @{user.userId}
            </code>
            <button onClick={copyUsername}
              className="p-2.5 bg-brand-500/15 text-brand-300 hover:bg-brand-500/25 rounded-xl transition-colors">
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <p className="text-xs text-white/40 mt-2">Use this username to sign in or share it so friends can add you. No two accounts can have the same username.</p>
        </div>

        {/* Email (private) */}
        <div className="card p-4">
          <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-2">Email (private)</label>
          <div className="text-sm text-white/80 bg-white/[0.05] border border-white/[0.08] px-3 py-2 rounded-xl truncate">
            {user.email}
          </div>
          <p className="text-xs text-white/40 mt-2">Only visible to you.</p>
        </div>

        {/* Edit section */}
        {editing ? (
          <div className="card p-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">Display Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">Username</label>
              <div className="relative">
                <AtSign size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35" />
                <input
                  className="input pl-8 lowercase"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.replace(/\s/g, ''))}
                  minLength={3}
                  maxLength={24}
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">Bio</label>
              <textarea className="input resize-none" rows={2} value={bio} onChange={(e) => setBio(e.target.value)}
                placeholder="Tell friends a bit about yourself…" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">Mood Badge</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {MOOD_EMOJIS.map((em) => (
                  <button
                    key={em || 'none'}
                    type="button"
                    onClick={() => setMoodEmoji(em)}
                    className={`w-8 h-8 rounded-full text-sm border ${moodEmoji === em ? 'border-brand-400 bg-brand-500/20' : 'border-white/10 bg-white/5'}`}
                  >
                    {em || '×'}
                  </button>
                ))}
              </div>
              <input className="input py-2 text-xs" placeholder="Status mood (e.g. Studying, Free to call)" value={moodText} onChange={(e) => setMoodText(e.target.value)} maxLength={40} />
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">
                <Sparkles size={11} /> Avatar Frame
              </label>
              <div className="flex gap-1.5">
                {FRAMES.map((fr) => (
                  <button
                    key={fr.id}
                    type="button"
                    onClick={() => setAvatarFrame(fr.id)}
                    className={`flex-1 py-1.5 rounded-xl text-[11px] font-semibold border ${avatarFrame === fr.id ? 'border-brand-400 bg-brand-500/20 text-white' : 'border-white/10 text-white/60'}`}
                  >
                    {fr.label}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">
                <Music size={11} /> Profile Music Anthem
              </label>
              <select className="input py-2 text-xs" value={anthemSongId} onChange={(e) => setAnthemSongId(e.target.value)}>
                <option value="">None</option>
                {STATUS_SONGS.map((s) => (
                  <option key={s.id} value={s.id}>{s.emoji} {s.title} — {s.artist}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="flex items-center gap-1 text-xs font-semibold text-white/45 uppercase tracking-wide mb-1">
                <Bell size={11} /> Call Ringtone
              </label>
              <select className="input py-2 text-xs" value={customRingtone} onChange={(e) => setCustomRingtone(e.target.value)}>
                <option value="default">Classic NIRO Chime</option>
                <option value="soft">Soft Bell</option>
                <option value="pulse">Synth Pulse</option>
                <option value="retro">Retro Ring</option>
              </select>
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setEditing(false); setName(user.name); setUsername(user.userId); setBio(user.bio ?? ''); }}
                className="flex-1 btn-ghost border border-white/15 flex items-center justify-center gap-2">
                <X size={15} /> Cancel
              </button>
              <button onClick={handleSave} disabled={saving}
                className="flex-1 btn-primary flex items-center justify-center gap-2">
                {saving ? <Spinner size={15} className="text-white" /> : <Save size={15} />}
                Save
              </button>
            </div>
          </div>
        ) : (
          <button onClick={() => setEditing(true)}
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border border-dashed border-white/20 text-white/60 hover:border-brand-400 hover:text-white transition-colors text-sm font-medium">
            <Edit3 size={16} />
            Edit Profile & Username
          </button>
        )}
      </div>
    </div>
  );
}
