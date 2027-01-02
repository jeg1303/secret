import React, { useEffect, useState } from 'react';
import {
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
  Ban,
  Clock,
  Megaphone,
  Download,
  ShieldOff,
  Flag,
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
  is_blocked?: boolean;
  is_suspended?: boolean;
  suspended_until?: string | null;
  block_reason?: string;
  last_seen: string | null;
  created_at: string;
  push_devices?: number;
}

interface Stats {
  total_users: number;
  online_users: number;
  blocked_users?: number;
  suspended_users?: number;
  total_conversations: number;
  total_groups: number;
  total_messages: number;
  push_devices: number;
}

interface AdminReport {
  id: string;
  reason: string;
  status: string;
  created_at: string;
  reporter_id: string;
  reporter_name: string;
  reporter_username: string;
  reported_id: string;
  reported_name: string;
  reported_username: string;
}

type Filter = 'all' | 'online' | 'blocked' | 'suspended';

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
  const [reports, setReports] = useState<AdminReport[]>([]);
  const [activeTab, setActiveTab] = useState<'users' | 'reports'>('users');
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({ name: '', username: '', email: '', password: '', bio: '' });
  const [editing, setEditing] = useState<AdminUser | null>(null);
  const [editForm, setEditForm] = useState({ name: '', username: '', email: '', bio: '', password: '' });
  const [deleting, setDeleting] = useState<AdminUser | null>(null);
  const [restricting, setRestricting] = useState<{ user: AdminUser; mode: 'block' | 'suspend' } | null>(null);
  const [restrictReason, setRestrictReason] = useState('');
  const [suspendHours, setSuspendHours] = useState<number>(24);
  const [showAnnounce, setShowAnnounce] = useState(false);
  const [announceForm, setAnnounceForm] = useState({ title: 'Announcement', message: '' });
  const [resetCodeInfo, setResetCodeInfo] = useState<{ user: AdminUser; code: string; expiresAt: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const authHeaders = (tok = adminToken) => ({ Authorization: `Bearer ${tok}` });

  async function fetchUsers(tok = adminToken) {
    if (!tok) return;
    setLoading(true);
    try {
      const [uRes, rRes] = await Promise.all([
        api.get('/admin/users', { headers: authHeaders(tok) }),
        api.get('/admin/reports', { headers: authHeaders(tok) }).catch(() => ({ data: { reports: [] } })),
      ]);
      setUsers(uRes.data.users || []);
      setStats(uRes.data.stats || null);
      setReports(rRes.data.reports || []);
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

  async function confirmRestrict(e: React.FormEvent) {
    e.preventDefault();
    if (!restricting || !adminToken) return;
    setSaving(true);
    try {
      await api.post(
        `/admin/users/${restricting.user.id}/status`,
        {
          action: restricting.mode,
          reason: restrictReason,
          durationHours: restricting.mode === 'suspend' ? suspendHours : undefined,
        },
        { headers: authHeaders() }
      );
      toast.success(
        restricting.mode === 'block'
          ? `Blocked @${restricting.user.user_id}`
          : `Suspended @${restricting.user.user_id}`
      );
      setRestricting(null);
      setRestrictReason('');
      fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed'));
    } finally {
      setSaving(false);
    }
  }

  async function handleUnrestrict(u: AdminUser, action: 'unblock' | 'unsuspend') {
    if (!adminToken) return;
    try {
      await api.post(`/admin/users/${u.id}/status`, { action }, { headers: authHeaders() });
      toast.success(action === 'unblock' ? `Unblocked @${u.user_id}` : `Unsuspended @${u.user_id}`);
      fetchUsers();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed'));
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

  async function handleSendAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setSaving(true);
    try {
      const r = await api.post('/admin/announce', announceForm, { headers: authHeaders() });
      toast.success(`Announcement sent to ${r.data.delivered} user(s)!`);
      setShowAnnounce(false);
      setAnnounceForm({ title: 'Announcement', message: '' });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to send announcement'));
    } finally {
      setSaving(false);
    }
  }

  async function updateReport(reportId: string, status: 'resolved' | 'dismissed') {
    if (!adminToken) return;
    try {
      await api.patch(`/admin/reports/${reportId}`, { status }, { headers: authHeaders() });
      setReports((prev) => prev.map((rep) => (rep.id === reportId ? { ...rep, status } : rep)));
      toast.success(`Report marked ${status}`);
    } catch {
      toast.error('Could not update report');
    }
  }

  function exportCSV() {
    const headers = ['Name', 'Username', 'Email', 'Online', 'Blocked', 'Suspended', 'PushDevices', 'Joined'];
    const lines = users.map((u) => [
      `"${(u.name || '').replace(/"/g, '""')}"`,
      u.user_id,
      u.email,
      u.is_online ? 'Yes' : 'No',
      u.is_blocked ? 'Yes' : 'No',
      u.is_suspended ? 'Yes' : 'No',
      u.push_devices ?? 0,
      new Date(u.created_at).toISOString(),
    ].join(','));
    const blob = new Blob([[headers.join(','), ...lines].join('\n')], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `niro-users-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Exported CSV!');
  }

  function copyText(val: string, label = 'Copied!') {
    navigator.clipboard?.writeText(val).catch(() => {});
    setCopiedId(val);
    toast.success(label);
    setTimeout(() => setCopiedId(null), 1500);
  }

  const filtered = users.filter((u) => {
    if (filter === 'online' && !u.is_online) return false;
    if (filter === 'blocked' && !u.is_blocked) return false;
    if (filter === 'suspended' && !u.is_suspended) return false;
    const q = search.toLowerCase().replace(/^@+/, '');
    return (
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.user_id.toLowerCase().includes(q)
    );
  });

  if (!adminToken) {
    return (
      <div className="keep-dark fixed inset-0 z-[220] flex items-center justify-center p-4 bg-black text-white">
        <div className="w-full max-w-sm rounded-3xl bg-[#0c0c10] border border-white/10 p-6">
          <button onClick={onClose} className="flex items-center gap-1.5 text-xs text-white/50 hover:text-white mb-5">
            <ArrowLeft size={14} /> Back to app
          </button>

          <div className="flex items-center gap-3 mb-5">
            <img src="/icons/icon-192.png" alt="NIRO" className="w-11 h-11 rounded-2xl object-cover shadow-glow-sm flex-shrink-0" />
            <div>
              <h1 className="text-lg font-bold text-white">NIRO Admin</h1>
              <p className="text-xs text-white/45">Protected administrator access</p>
            </div>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-white/55 mb-1">Admin Email</label>
              <input type="email" className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="admin@example.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div>
              <label className="block text-xs font-medium text-white/55 mb-1">Admin Password</label>
              <input type="password" className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} required />
            </div>
            <button type="submit" disabled={loginLoading} className="btn-primary w-full flex items-center justify-center gap-2 mt-2">
              {loginLoading && <Spinner size={16} className="text-white" />}
              Sign In as Admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="keep-dark fixed inset-0 z-[220] bg-black text-white flex flex-col overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between px-3 sm:px-5 py-3 bg-[#08080c] border-b border-white/10 flex-shrink-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <button onClick={onClose} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white">
            <ArrowLeft size={18} />
          </button>
          <img src="/icons/icon-192.png" alt="NIRO" className="w-8 h-8 rounded-xl object-cover flex-shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm sm:text-base font-bold text-white flex items-center gap-1.5">
              NIRO Admin
            </h1>
            <p className="text-[11px] text-white/45 truncate hidden sm:block">Block, suspend, announce, export & manage all accounts</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 flex-shrink-0">
          <button onClick={() => setShowAnnounce(true)} className="px-2.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-semibold flex items-center gap-1" title="Broadcast Announcement">
            <Megaphone size={14} /> <span className="hidden md:inline">Announce</span>
          </button>
          <button onClick={exportCSV} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/80" title="Export CSV">
            <Download size={15} />
          </button>
          <button onClick={() => fetchUsers()} className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-white/80" title="Refresh">
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
          <button onClick={() => setShowCreate(true)} className="px-2.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1">
            <Plus size={14} /> <span className="hidden sm:inline">Add</span>
          </button>
          <button onClick={handleAdminLogout} className="px-2.5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 text-red-400 text-xs font-semibold">
            Out
          </button>
        </div>
      </header>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-4 max-w-5xl w-full mx-auto">
        {stats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            <StatCard icon={<Users size={15} className="text-brand-400" />} label="Users" value={`${stats.online_users}/${stats.total_users}`} sub="online / total" />
            <StatCard icon={<Ban size={15} className="text-red-400" />} label="Blocked" value={stats.blocked_users ?? 0} sub="accounts" />
            <StatCard icon={<Clock size={15} className="text-amber-400" />} label="Suspended" value={stats.suspended_users ?? 0} sub="accounts" />
            <StatCard icon={<MessageSquare size={15} className="text-emerald-400" />} label="Messages" value={stats.total_messages} sub={`${stats.total_conversations} chats`} />
            <StatCard icon={<Hash size={15} className="text-violet-400" />} label="Groups" value={stats.total_groups} sub="active" />
            <StatCard icon={<Bell size={15} className="text-sky-400" />} label="Push" value={stats.push_devices} sub="devices" />
          </div>
        )}

        {/* Tab Switcher: Users vs Reports */}
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
              activeTab === 'users' ? 'bg-brand-600 text-white' : 'bg-white/[0.06] text-white/65 hover:text-white'
            }`}
          >
            <Users size={14} /> Users ({users.length})
          </button>
          <button
            onClick={() => setActiveTab('reports')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
              activeTab === 'reports' ? 'bg-amber-600 text-white' : 'bg-white/[0.06] text-white/65 hover:text-white'
            }`}
          >
            <Flag size={14} /> Reports ({reports.filter((r) => r.status === 'open').length} open)
          </button>
        </div>

        {activeTab === 'reports' ? (
          <div className="rounded-2xl bg-[#0c0c10] border border-white/10 overflow-hidden">
            {reports.length === 0 ? (
              <div className="py-12 text-center text-sm text-white/40">No user reports yet</div>
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {reports.map((rep) => {
                  const reportedUser = users.find((u) => u.id === rep.reported_id);
                  return (
                    <div key={rep.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-white">@{rep.reported_username}</span>
                          <span className="text-[11px] text-white/45">reported by @{rep.reporter_username}</span>
                          <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded ${
                            rep.status === 'open'
                              ? 'bg-amber-500/20 text-amber-300'
                              : rep.status === 'resolved'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-white/10 text-white/50'
                          }`}>
                            {rep.status}
                          </span>
                        </div>
                        <p className="text-xs text-white/80 mt-1">{rep.reason}</p>
                        <p className="text-[10px] text-white/35 mt-0.5">{new Date(rep.created_at).toLocaleString()}</p>
                      </div>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        {reportedUser && !reportedUser.is_blocked && (
                          <button
                            onClick={() => { setRestricting({ user: reportedUser, mode: 'block' }); setRestrictReason(rep.reason); }}
                            className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-medium"
                          >
                            Block
                          </button>
                        )}
                        {rep.status === 'open' && (
                          <>
                            <button
                              onClick={() => updateReport(rep.id, 'resolved')}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium"
                            >
                              Resolve
                            </button>
                            <button
                              onClick={() => updateReport(rep.id, 'dismissed')}
                              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white/70 text-xs font-medium"
                            >
                              Dismiss
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
        <>
        {/* Search + Filter chips */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
            <input
              className="w-full rounded-xl pl-10 pr-4 py-2.5 bg-white/5 border border-white/10 text-white text-sm"
              placeholder="Search name, @username, or email…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto scrollbar-hide">
            {(['all', 'online', 'blocked', 'suspended'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold capitalize whitespace-nowrap ${
                  filter === f ? 'bg-brand-600 text-white' : 'bg-white/[0.06] text-white/60 hover:text-white'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* Users list */}
        <div className="rounded-2xl bg-[#0c0c10] border border-white/10 overflow-hidden">
          {loading && users.length === 0 ? (
            <div className="py-16 flex justify-center"><Spinner size={24} className="text-brand-400" /></div>
          ) : filtered.length === 0 ? (
            <div className="py-12 text-center text-sm text-white/40">No users match this filter</div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {filtered.map((u) => (
                <div key={u.id} className="p-3.5 sm:p-4 flex flex-col gap-3 hover:bg-white/[0.02]">
                  <div className="flex items-start gap-3">
                    <Avatar name={u.name} avatar={u.avatar} id={u.id} size="sm" online={u.is_online} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-semibold text-white truncate">{u.name}</span>
                        <button
                          onClick={() => copyText(`@${u.user_id}`, 'Username copied!')}
                          className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-brand-500/20 text-brand-300 flex items-center gap-1"
                        >
                          @{u.user_id}
                          {copiedId === `@${u.user_id}` ? <Check size={10} className="text-emerald-400" /> : <Copy size={10} />}
                        </button>
                        {u.is_blocked && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-500/20 text-red-400">BLOCKED</span>
                        )}
                        {u.is_suspended && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300">
                            SUSPENDED{u.suspended_until ? ` until ${new Date(u.suspended_until).toLocaleDateString()}` : ''}
                          </span>
                        )}
                        {(u.push_devices ?? 0) > 0 && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 flex items-center gap-1">
                            <Bell size={9} /> {u.push_devices}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/55 truncate">{u.email}</p>
                      {u.block_reason && (u.is_blocked || u.is_suspended) && (
                        <p className="text-[11px] text-red-300/80 mt-0.5">Reason: {u.block_reason}</p>
                      )}
                      <p className="text-[10px] text-white/35 mt-0.5">
                        Joined {new Date(u.created_at).toLocaleDateString()} • {u.is_online ? 'Online' : u.last_seen ? `Last seen ${new Date(u.last_seen).toLocaleString()}` : 'Offline'}
                      </p>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 flex-wrap pl-0 sm:pl-12">
                    <button onClick={() => handleGenerateResetCode(u)} className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 text-xs font-medium flex items-center gap-1">
                      <KeyRound size={12} /> Code
                    </button>
                    <button
                      onClick={() => {
                        setEditing(u);
                        setEditForm({ name: u.name, username: u.user_id, email: u.email, bio: u.bio || '', password: '' });
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-medium flex items-center gap-1"
                    >
                      <Pencil size={12} /> Edit
                    </button>
                    {u.is_suspended ? (
                      <button onClick={() => handleUnrestrict(u, 'unsuspend')} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium flex items-center gap-1">
                        <ShieldOff size={12} /> Unsuspend
                      </button>
                    ) : (
                      <button onClick={() => { setRestricting({ user: u, mode: 'suspend' }); setRestrictReason(''); setSuspendHours(24); }} className="px-2.5 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 text-xs font-medium flex items-center gap-1">
                        <Clock size={12} /> Suspend
                      </button>
                    )}
                    {u.is_blocked ? (
                      <button onClick={() => handleUnrestrict(u, 'unblock')} className="px-2.5 py-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-medium flex items-center gap-1">
                        <ShieldOff size={12} /> Unblock
                      </button>
                    ) : (
                      <button onClick={() => { setRestricting({ user: u, mode: 'block' }); setRestrictReason(''); }} className="px-2.5 py-1.5 rounded-lg bg-red-500/15 hover:bg-red-500/25 text-red-300 text-xs font-medium flex items-center gap-1">
                        <Ban size={12} /> Block
                      </button>
                    )}
                    <button onClick={() => setDeleting(u)} className="px-2.5 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600/35 text-red-400 text-xs font-medium flex items-center gap-1">
                      <Trash2 size={12} /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
        </>
        )}
      </div>

      {/* Create Modal */}
      {showCreate && (
        <ModalShell title="Create User Account" onClose={() => setShowCreate(false)}>
          <form onSubmit={handleCreateUser} className="space-y-3">
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="Full Name" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm lowercase" placeholder="Username (blank = auto-generate)" value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value.replace(/\s/g, '') })} />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" type="email" placeholder="Email" value={createForm.email} onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" type="password" minLength={8} placeholder="Password (min 8 chars)" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="Bio (optional)" value={createForm.bio} onChange={(e) => setCreateForm({ ...createForm, bio: e.target.value })} />
            <button type="submit" disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
              {saving && <Spinner size={15} className="text-white" />} Create Account
            </button>
          </form>
        </ModalShell>
      )}

      {/* Edit Modal */}
      {editing && (
        <ModalShell title="Edit User" onClose={() => setEditing(null)}>
          <form onSubmit={handleEditUser} className="space-y-3">
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="Full Name" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm lowercase" placeholder="Username" value={editForm.username} onChange={(e) => setEditForm({ ...editForm, username: e.target.value.replace(/\s/g, '') })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" type="email" placeholder="Email" value={editForm.email} onChange={(e) => setEditForm({ ...editForm, email: e.target.value })} required />
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="Bio" value={editForm.bio} onChange={(e) => setEditForm({ ...editForm, bio: e.target.value })} />
            <div>
              <label className="flex items-center gap-1.5 text-[11px] text-amber-300 mb-1">
                <KeyRound size={12} /> New Password (leave blank to keep)
              </label>
              <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" type="password" minLength={8} placeholder="Reset password…" value={editForm.password} onChange={(e) => setEditForm({ ...editForm, password: e.target.value })} />
            </div>
            <button type="submit" disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
              {saving && <Spinner size={15} className="text-white" />} Save Changes
            </button>
          </form>
        </ModalShell>
      )}

      {/* Block / Suspend Modal */}
      {restricting && (
        <ModalShell
          title={`${restricting.mode === 'block' ? 'Block' : 'Suspend'} @${restricting.user.user_id}`}
          onClose={() => setRestricting(null)}
        >
          <form onSubmit={confirmRestrict} className="space-y-3">
            {restricting.mode === 'suspend' && (
              <div>
                <label className="block text-xs text-white/60 mb-1">Suspension Duration</label>
                <select
                  value={suspendHours}
                  onChange={(e) => setSuspendHours(Number(e.target.value))}
                  className="w-full rounded-xl px-4 py-2.5 bg-[#16161c] border border-white/15 text-white text-sm"
                >
                  <option value={1}>1 hour</option>
                  <option value={24}>24 hours</option>
                  <option value={168}>7 days</option>
                  <option value={720}>30 days</option>
                  <option value={0}>Until manually unsuspended</option>
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs text-white/60 mb-1">Reason (shown to user)</label>
              <input
                className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm"
                placeholder="Optional reason…"
                value={restrictReason}
                onChange={(e) => setRestrictReason(e.target.value)}
              />
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => setRestricting(null)} className="flex-1 py-2.5 rounded-xl bg-white/10 text-white text-sm font-medium">Cancel</button>
              <button type="submit" disabled={saving} className="flex-1 btn-danger text-sm flex items-center justify-center gap-2">
                {saving && <Spinner size={15} className="text-white" />}
                {restricting.mode === 'block' ? 'Block User' : 'Suspend User'}
              </button>
            </div>
          </form>
        </ModalShell>
      )}

      {/* Announcement Modal */}
      {showAnnounce && (
        <ModalShell title="Broadcast Announcement" onClose={() => setShowAnnounce(false)}>
          <form onSubmit={handleSendAnnouncement} className="space-y-3">
            <input className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm" placeholder="Title" value={announceForm.title} onChange={(e) => setAnnounceForm({ ...announceForm, title: e.target.value })} required />
            <textarea className="w-full rounded-xl px-4 py-2.5 bg-white/5 border border-white/15 text-white text-sm resize-none" rows={4} placeholder="Message sent to all active users (in-app + phone push)…" value={announceForm.message} onChange={(e) => setAnnounceForm({ ...announceForm, message: e.target.value })} required />
            <button type="submit" disabled={saving} className="btn-primary w-full flex items-center justify-center gap-2">
              {saving && <Spinner size={15} className="text-white" />} Send to All Users
            </button>
          </form>
        </ModalShell>
      )}

      {/* Delete Confirmation */}
      {deleting && (
        <ModalShell title={`Delete @${deleting.user_id}?`} onClose={() => setDeleting(null)}>
          <div className="text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mx-auto mb-3">
              <AlertTriangle size={22} className="text-red-400" />
            </div>
            <p className="text-xs text-white/60 mb-5">
              Permanently deletes <b>{deleting.name}</b> ({deleting.email}) and all their chats, messages, and call logs.
            </p>
            <div className="flex gap-2.5">
              <button onClick={() => setDeleting(null)} disabled={saving} className="flex-1 py-2.5 rounded-xl bg-white/10 text-white text-sm font-medium">Cancel</button>
              <button onClick={confirmDeleteUser} disabled={saving} className="flex-1 btn-danger flex items-center justify-center gap-2 text-sm">
                {saving && <Spinner size={15} className="text-white" />} Delete
              </button>
            </div>
          </div>
        </ModalShell>
      )}

      {/* Reset Code Modal */}
      {resetCodeInfo && (
        <ModalShell title="Password Reset Code" onClose={() => setResetCodeInfo(null)}>
          <div className="text-center">
            <p className="text-xs text-white/60 mb-4">
              Share this 6-digit code with <b>@{resetCodeInfo.user.user_id}</b> (valid 15 min):
            </p>
            <button
              onClick={() => copyText(resetCodeInfo.code, 'Reset code copied!')}
              className="w-full py-3 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-300 font-mono text-2xl tracking-[0.3em] font-bold mb-4 flex items-center justify-center gap-3"
            >
              {resetCodeInfo.code} <Copy size={16} />
            </button>
            <button onClick={() => setResetCodeInfo(null)} className="btn-primary w-full text-sm">Done</button>
          </div>
        </ModalShell>
      )}
    </div>
  );
}

function ModalShell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-[250] bg-black/85 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#0c0c10] border border-white/15 p-5">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-white">{title}</h2>
          <button onClick={onClose} className="text-white/50 hover:text-white"><X size={18} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}

function StatCard({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string | number; sub: string }) {
  return (
    <div className="rounded-2xl bg-[#0c0c10] border border-white/10 p-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-[10px] text-white/45 font-medium">{label}</span>
        {icon}
      </div>
      <div className="text-base font-bold text-white">{value}</div>
      <div className="text-[10px] text-white/35">{sub}</div>
    </div>
  );
}
