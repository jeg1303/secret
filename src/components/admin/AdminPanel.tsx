import React, { useEffect, useState } from 'react';
import {
  ShieldCheck,
  Users,
  MessageSquare,
  Hash,
  Bell,
  Search,
  Plus,
  KeyRound,
  Trash2,
  X,
  ArrowLeft,
  RefreshCw,
  Copy,
  Check,
  Pencil,
  AlertTriangle,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../lib/api';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';

interface AdminUser {
  id: string;
  user_id: string;
  name: string;
  email: string;
  bio: string;
  avatar: string;
  is_online: boolean;
  last_seen: string | null;
  created_at: string;
  push_devices?: number;
}

interface Stats {
  total_users: number;
  online_users: number;
  total_conversations: number;
  total_groups: number;
  total_messages: number;
  push_devices: number;
}

interface Props {
  onClose: () => void;
}

const ADMIN_TOKEN_KEY = 'nnp_admin_token';

export default function AdminPanel({ onClose }: Props) {
  const [adminToken, setAdminToken] = useState<string | null>(() => localStorage.getItem(ADMIN_TOKEN_KEY));
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', username: '', email: '', password: '', bio: '' });
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState({ name: '', username: '', email: '', bio: '', password: '' });
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [resetCodeInfo, setResetCodeInfo] = useState<{ user: AdminUser; code: string; expiresAt: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const authHeaders = (tok = adminToken) => ({ Authorization: `Bearer ${tok}` });

  async function fetchUsers(tok = adminToken) {
    if (!tok) return;
    setLoading(true);
    try {
      const r = await api.get('/admin/users', { headers: authHeaders(tok) });
      setUsers(r.data.users || []);
      setStats(r.data.stats || null);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem(ADMIN_TOKEN_KEY);
        setAdminToken(null);
      } else {
        toast.error(getErrorMessage(err, 'Failed to load admin data'));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (adminToken) fetchUsers(adminToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  async function handleAdminLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginLoading(true);
    try {
      const r = await api.post('/admin/login', { email, password });
      localStorage.setItem(ADMIN_TOKEN_KEY, r.data.token);
      setAdminToken(r.data.token);
      setPassword('');
      toast.success('Admin signed in');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Admin login failed'));
    } finally {
      setLoginLoading(false);
    }
  }

  function handleAdminLogout() {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    setAdminToken(null);
    setUsers([]);
    setStats(null);
    toast.success('Admin signed out');
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSaving(true);
    try {
      await api.post('/admin/users', createForm, { headers: authHeaders() });
      toast.success('User created!');
      setShowCreate(false);
      setCreateForm({ name: '', username: '', email: '', password: '', bio: '' });
      fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to create user'));
    } finally {
      setSaving(false);
    }
  }

  async function handleEditUser(e: React.FormEvent) {
    e.preventDefault();
    if (!editing || !adminToken) return;
    setSaving(true);
    try {
      const payload: Record<string, string> = {
        name: editForm.name,
        username: editForm.username,
        email: editForm.email,
        bio: editForm.bio,
      };
      if (editForm.password.trim()) payload.password = editForm.password;
      await api.patch(`/admin/users/${editing.id}`, payload, { headers: authHeaders() });
      toast.success(editForm.password.trim() ? 'User updated & password reset!' : 'User updated!');
      setEditing(null);
      fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update user'));
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteUser() {
    if (!deleting || !adminToken) return;
    setSaving(true);
    try {
      await api.delete(`/admin/users/${deleting.id}`, { headers: authHeaders() });
      toast.success(`Deleted @${deleting.user_id}`);
      setDeleting(null);
      fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete user'));
    } finally {
      setSaving(false);
    }
  }

  async function handleGenerateResetCode(u: AdminUser) {
    if (!adminToken) return;
    try {
      const r = await api.post(`/admin/users/${u.id}/reset-code`, {}, { headers: authHeaders() });
      setResetCodeInfo({ user: u, code: r.data.code, expiresAt: r.data.expiresAt });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not generate reset code'));
    }
  }

  function copyText(val: string, label = 'Copied!') {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(val);
    toast.success(label);
    setTimeout(() => setCopiedId(null), 1500);
  }

  const filtered = users.filter((u) => {
    const q = search.toLowerCase().replace(/^@+/, '');
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.user_id.toLowerCase().includes(q)
    );
  });

  if (!adminToken) {
    return (
      <div className="fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black">
        <div className="w-full max-w-sm card p-6">
          <button
            onClick={onClose}
            className="flex items-center gap-1.5 text-xs text-white/50 hover:text-white mb-5"
          >
            <ArrowLeft size={14} /> Back to app
          </button>

          <div className="flex items-center gap-3 mb-5">
            <div className="w-11 h-11 rounded-2xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
              <ShieldCheck size={22} className="text-emerald-400" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Admin Portal</h1>
              <p className="text-xs text-white/45">Manage users & login accounts</p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-white/55 mb-1">Admin Email</label>
              <input
                type="email"
                className="input"
                placeholder="admin@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-white/55 mb-1">Admin Password</label>
              <input
                type="password"
                className="input"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <button
              type="submit"
              disabled={loginLoading}
              className="btn-primary w-full flex items-center justify-center gap-2 mt-2"
            >
              {loginLoading && <Spinner size={16} className="text-white" />}
              Sign In as Admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[220] bg-black flex flex-col overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between px-4 py-3 glass-bar border-b border-glass flex-shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onClose} className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/80">
            <ArrowLeft size={18} />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
              <ShieldCheck size={17} className="text-emerald-400" /> Admin Panel
            </h1>
            <p className="text-[11px] text-white/45 truncate">Manage users, usernames, passwords & deletions</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => fetchUsers()}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/75"
            title="Refresh"
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          </button>
          <button
            onClick={() => setShowCreate(true)}
            className="px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1.5"
          >
            <Plus size={15} /> <span className="hidden sm:inline">Add User</span>
          </button>
          <button
            onClick={handleAdminLogout}
            className="px-3 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-semibold"
          >
            Logout
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 max-w-5xl w-full mx-auto">
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <StatCard icon={<Users size={16} className="text-brand-400" />} label="Users" value={`${stats.online_users} / ${stats.total_users}`} sub="online / total" />
            <StatCard icon={<MessageSquare size={16} className="text-emerald-400" />} label="Messages" value={stats.total_messages} sub={`${stats.total_conversations} chats`} />
            <StatCard icon={<Hash size={16} className="text-violet-400" />} label="Groups" value={stats.total_groups} sub="active groups" />
            <StatCard icon={<Bell size={16} className="text-amber-400" />} label="Phone Push" value={stats.push_devices} sub="subscribed devices" />
          </div>
        )}

        <div className="relative">
          <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            className="input pl-10"
            placeholder="Search by name, @username, or email…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="card overflow-hidden">
          {loading && users.length === 0 ? (
            <div className="py-16 flex justify-center">
              <Spinner size={24} className="text-brand-400" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/40">No users found</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filtered.map((u) => (
                <div key={u.id} className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center gap-3 hover:bg-white/[0.02]">
                  <div className="flex items-center gap-3 flex-1 min-w-0">
                    <Avatar name={u.name} avatar={u.avatar} id={u.id} size="sm" online={u.is_online} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">{u.name}</span>
                        <button
                          onClick={() => copyText(`@${u.user_id}`, 'Username copied!')}
                          className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-brand-500/15 text-brand-300 hover:bg-brand-500/25 flex items-center gap-1"
                        >
                          @{u.user_id}
                          {copiedId === `@${u.user_id}` ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                        </button>
                        {(u.push_devices ?? 0) > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 flex items-center gap-1">
                            <Bell size={9} /> {u.push_devices}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/50 truncate">{u.email}</p>
                      <p className="text-[10px] text-white/30 mt-0.5">
                        Joined {new Date(u.created_at).toLocaleDateString()} • {u.is_online ? 'Online' : u.last_seen ? `Last seen ${new Date(u.last_seen).toLocaleString()}` : 'Offline'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 self-end sm:self-center flex-wrap">
                    <button
                      onClick={() => handleGenerateResetCode(u)}
                      className="px-2.5 py-1.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium flex items-center gap-1"
                      title="Generate 6-digit password reset code"
                    >
                      <KeyRound size={12} /> Code
                    </button>
                    <button
                      onClick={() => {
                        setEditing(u);
                        setEditForm({ name: u.name, username: u.user_id, email: u.email, bio: u.bio || '', password: '' });
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/85 text-xs font-medium flex items-center gap-1"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    <button
                      onClick={() => setDeleting(u)}
                      className="px-2.5 py-1.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-medium flex items-center gap-1"
                      title="Delete user"
                    >
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Create User Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[240] bg-black/80 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Create User Account</h2>
              <button onClick={() => setShowCreate(false)} className="text-white/50 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleCreateUser} className="space-y-3">
              <input className="input" placeholder="Full Name" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} required />
              <input className="input lowercase" placeholder="Username (unique, e.g. jegan13)" value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value.replace(/\s/g, '') })} />
              <input className="input" type="email" placeholder="Email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} required />
              <input className="input" type="password" minLength={8} placeholder="Password (min 8 chars)" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} required />
              <input className="input" placeholder="Bio (optional)" value={createForm.bio} onChange={(e) => setCreateForm({ ...createForm, bio: e.target.value })} />
              <button type="submit" disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
                {saving && <Spinner size={15} className="text-white" />} Create Account
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit User Modal */}
      {editing && (
        <div className="fixed inset-0 z-[240] bg-black/80 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-white">Edit User</h2>
              <button onClick={() => setEditing(null)} className="text-white/50 hover:text-white"><X size={18} /></button>
            </div>
            <form onSubmit={handleEditUser} className="space-y-3">
              <input className="input" placeholder="Full Name" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
              <input className="input lowercase" placeholder="Username" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value.replace(/\s/g, '') })} required />
              <input className="input" type="email" placeholder="Email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} required />
              <input className="input" placeholder="Bio" value={editForm.bio} onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })} />
              <div>
                <label className="flex items-center gap-1.5 text-[11px] text-amber-300 mb-1">
                  <KeyRound size={12} /> New Password (leave blank to keep)
                </label>
                <input className="input" type="password" minLength={8} placeholder="Reset password…" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} />
              </div>
              <button type="submit" disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
                {saving && <Spinner size={15} className="text-white" />} Save Changes
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (replaces browser confirm() which fails on some mobile/PWAs) */}
      {deleting && (
        <div className="fixed inset-0 z-[250] bg-black/85 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5 text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle size={22} className="text-red-400" />
            </div>
            <h2 className="text-base font-bold text-white mb-1">Delete @{deleting.user_id}?</h2>
            <p className="text-xs text-white/55 mb-5">
              This permanently removes <b>{deleting.name}</b> ({deleting.email}) and all their chats, messages, and friendships.
            </p>
            <div className="flex gap-2.5">
              <button
                onClick={() => setDeleting(null)}
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white text-sm font-medium"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteUser}
                disabled={saving}
                className="flex-1 btn-danger flex items-center justify-center gap-2 text-sm"
              >
                {saving && <Spinner size={15} className="text-white" />} Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Code Display Modal */}
      {resetCodeInfo && (
        <div className="fixed inset-0 z-[250] bg-black/85 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm p-5 text-center">
            <h2 className="text-base font-bold text-white mb-1">Password Reset Code</h2>
            <p className="text-xs text-white/55 mb-4">
              Share this 6-digit code with <b>@{resetCodeInfo.user.user_id}</b> (expires in 15 min):
            </p>
            <button
              onClick={() => copyText(resetCodeInfo.code, 'Reset code copied!')}
              className="w-full py-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-2xl tracking-[0.3em] font-bold mb-4 hover:bg-amber-500/20 flex items-center justify-center gap-3"
            >
              {resetCodeInfo.code}
              <Copy size={16} />
            </button>
            <button onClick={() => setResetCodeInfo(null)} className="btn-primary w-full text-sm">Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string | number; sub: string }) {
  return (
    <div className="card p-3.5">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[11px] text-white/45 font-medium">{label}</span>
        {icon}
      </div>
      <div className="text-lg font-bold text-white">{value}</div>
      <div className="text-[10px] text-white/35">{sub}</div>
    </div>
  );
}
