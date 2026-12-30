import React, { useState, useRef } from 'react';
import { Copy, Check, Edit3, Camera, Save, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { usersApi } from '../../lib/api';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { AuthUser } from '../../types';

export default function ProfilePanel() {
  const { user, setAuth, token } = useAppStore();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [bio, setBio] = useState(user?.bio ?? '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleSave() {
    setSaving(true);
    try {
      const r = await usersApi.updateProfileJson({ name: name.trim(), bio: bio.trim() });
      const updated = { ...user, ...r.data } as AuthUser;
      setAuth(updated, token!);
      toast.success('Profile updated!');
      setEditing(false);
    } catch {
      toast.error('Update failed');
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('avatar', file);
    setSaving(true);
    try {
      const r = await usersApi.updateProfile(fd);
      const updated = { ...user, ...r.data } as AuthUser;
      setAuth(updated, token!);
      toast.success('Photo updated!');
    } catch {
      toast.error('Upload failed');
    } finally {
      setSaving(false);
      e.target.value = '';
    }
  }

  function copyId() {
    navigator.clipboard.writeText(user?.userId ?? '');
    setCopied(true);
    toast.success('User ID copied!');
    setTimeout(() => setCopied(false), 2000);
  }

  if (!user) return null;

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h2 className="text-base font-bold text-surface-900 dark:text-surface-50">Profile</h2>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6 space-y-6">
        {/* Avatar section */}
        <div className="flex flex-col items-center pt-4">
          <div className="relative">
            <Avatar name={user.name} avatar={user.avatar} id={user._id} size="xl" />
            <button
              onClick={() => fileRef.current?.click()}
              className="absolute bottom-1 right-1 w-8 h-8 bg-brand-500 text-white rounded-full flex items-center justify-center shadow-glow-sm hover:bg-brand-600 transition-colors"
            >
              <Camera size={14} />
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleAvatarUpload} />
          </div>
          <h3 className="mt-3 text-lg font-bold text-surface-900 dark:text-surface-50">{user.name}</h3>
          {user.bio && (
            <p className="text-sm text-surface-500 text-center mt-1 max-w-[200px]">{user.bio}</p>
          )}
        </div>

        {/* User ID */}
        <div className="card p-4">
          <label className="block text-xs font-semibold text-surface-500 uppercase tracking-wide mb-2">Your User ID</label>
          <div className="flex items-center gap-2">
            <code className="flex-1 text-sm font-mono text-surface-800 dark:text-surface-200 bg-surface-50 dark:bg-surface-700 px-3 py-2 rounded-xl truncate">
              {user.userId}
            </code>
            <button onClick={copyId}
              className="p-2.5 bg-brand-500/10 text-brand-600 dark:text-brand-400 hover:bg-brand-500/20 rounded-xl transition-colors">
              {copied ? <Check size={16} /> : <Copy size={16} />}
            </button>
          </div>
          <p className="text-xs text-surface-400 mt-2">Share this ID so friends can find you. It never changes.</p>
        </div>

        {/* Email (private) */}
        <div className="card p-4">
          <label className="block text-xs font-semibold text-surface-500 uppercase tracking-wide mb-2">Email (private)</label>
          <div className="text-sm text-surface-700 dark:text-surface-300 bg-surface-50 dark:bg-surface-700 px-3 py-2 rounded-xl">
            {user.email}
          </div>
          <p className="text-xs text-surface-400 mt-2">Only visible to you.</p>
        </div>

        {/* Edit section */}
        {editing ? (
          <div className="card p-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold text-surface-500 uppercase tracking-wide mb-1.5">Display Name</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div>
              <label className="block text-xs font-semibold text-surface-500 uppercase tracking-wide mb-1.5">Bio</label>
              <textarea className="input resize-none" rows={3} value={bio} onChange={(e) => setBio(e.target.value)}
                placeholder="Tell friends a bit about yourself…" />
            </div>
            <div className="flex gap-2">
              <button onClick={() => { setEditing(false); setName(user.name); setBio(user.bio ?? ''); }}
                className="flex-1 btn-ghost border border-surface-200 dark:border-surface-700 flex items-center justify-center gap-2">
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
            className="w-full flex items-center justify-center gap-2 py-3 rounded-xl border-2 border-dashed border-surface-200 dark:border-surface-700 text-surface-500 hover:border-brand-400 hover:text-brand-500 transition-colors text-sm font-medium">
            <Edit3 size={16} />
            Edit Profile
          </button>
        )}
      </div>
    </div>
  );
}
