import React, { useEffect, useState } from 'react';
import {
  X, Phone, Video, MessageCircle, BellOff, Bell, Ban, Flag,
  Users, Image as ImageIcon, Calendar, Check, UserX, Clock,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { conversationsApi, friendsApi, getErrorMessage } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { formatLastSeen } from '../../lib/utils';
import { unlockAudio } from '../../lib/notifications';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { PublicProfile } from '../../types';

export default function UserProfileModal() {
  const {
    viewProfile,
    closeUserProfile,
    mutedIds,
    toggleMuteChat,
    setActiveConv,
    setActiveSection,
    setMobilePanel,
    setPendingCall,
    updateConversation,
    user: me,
  } = useAppStore();

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!viewProfile?.userId) return;
    setLoading(true);
    setProfile(null);
    setShowReport(false);
    setReportReason('');
    api.get(`/users/${viewProfile.userId}/profile`)
      .then((r) => setProfile(r.data))
      .catch(() => toast.error('Could not load profile'))
      .finally(() => setLoading(false));
  }, [viewProfile?.userId]);

  if (!viewProfile) return null;

  const isMuted = profile?.convId ? mutedIds.includes(profile.convId) : false;

  async function openChat() {
    if (!profile) return;
    try {
      let convId = profile.convId;
      if (!convId) {
        const r = await conversationsApi.getOrCreate(profile._id);
        updateConversation(r.data);
        convId = r.data._id;
      }
      setActiveSection('chats');
      setActiveConv(convId);
      setMobilePanel('chat');
      closeUserProfile();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not open chat'));
    }
  }

  async function callUser(type: 'voice' | 'video') {
    if (!profile) return;
    unlockAudio();
    let convId = profile.convId;
    if (!convId) {
      try {
        const r = await conversationsApi.getOrCreate(profile._id);
        updateConversation(r.data);
        convId = r.data._id;
      } catch {
        toast.error('Add as friend first to call');
        return;
      }
    }
    setActiveConv(convId);
    setPendingCall({
      type,
      convId: convId!,
      remoteUser: { id: profile._id, name: profile.name, avatar: profile.avatar },
      direction: 'outgoing',
    });
    closeUserProfile();
  }

  async function respondRequest(action: 'accept' | 'reject') {
    if (!viewProfile?.requestId) return;
    setBusy(true);
    try {
      await friendsApi.respondRequest(viewProfile.requestId, action);
      toast.success(action === 'accept' ? 'Friend request accepted!' : 'Request declined');
      viewProfile.onResponded?.();
      closeUserProfile();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed'));
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock() {
    if (!profile) return;
    const action = profile.isBlockedByMe ? 'unblock' : 'block';
    setBusy(true);
    try {
      await api.post('/users/block', { targetId: profile._id, action });
      setProfile({ ...profile, isBlockedByMe: !profile.isBlockedByMe });
      toast.success(action === 'block' ? `Blocked @${profile.userId}` : `Unblocked @${profile.userId}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed'));
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!profile) return;
    setBusy(true);
    try {
      await api.post('/users/report', { targetId: profile._id, reason: reportReason || 'Inappropriate behavior' });
      toast.success('Report sent to Admin');
      setShowReport(false);
      setReportReason('');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Report failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[260] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" onClick={closeUserProfile}>
      <div className="card w-full max-w-sm overflow-hidden max-h-[90vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        {/* Header bar */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
          <span className="text-sm font-bold text-white">Profile</span>
          <button onClick={closeUserProfile} className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/75">
            <X size={16} />
          </button>
        </div>

        <div className="overflow-y-auto p-5">
          {loading || !profile ? (
            <div className="py-12 flex justify-center"><Spinner size={24} className="text-brand-400" /></div>
          ) : (
            <div className="space-y-4">
              {/* Avatar & identity */}
              <div className="flex flex-col items-center text-center">
                <Avatar name={profile.name} avatar={profile.avatar} id={profile._id} size="xl" online={profile.isOnline} />
                <h2 className="text-lg font-bold text-white mt-3">{profile.name}</h2>
                <p className="text-xs font-mono text-brand-400">@{profile.userId}</p>
                {profile.lastSeen !== null && (
                  <p className="text-[11px] text-white/45 mt-1">
                    {profile.isOnline ? '🟢 Online now' : profile.lastSeen ? formatLastSeen(profile.lastSeen) : ''}
                  </p>
                )}
                {profile.bio && (
                  <p className="text-xs text-white/70 mt-2.5 px-3 py-2 rounded-xl bg-white/[0.04] border border-white/[0.07] w-full">
                    {profile.bio}
                  </p>
                )}
              </div>

              {/* Friend Request Accept / Decline bar */}
              {viewProfile.requestId && (
                <div className="flex gap-2">
                  <button
                    onClick={() => respondRequest('accept')}
                    disabled={busy}
                    className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <Check size={15} /> Accept Request
                  </button>
                  <button
                    onClick={() => respondRequest('reject')}
                    disabled={busy}
                    className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                  >
                    <UserX size={15} /> Decline
                  </button>
                </div>
              )}

              {/* Quick actions */}
              {profile._id !== me?._id && profile.isFriend && (
                <div className="grid grid-cols-3 gap-2">
                  <button onClick={openChat} className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center gap-1 text-white text-[11px] font-medium">
                    <MessageCircle size={17} className="text-brand-400" /> Chat
                  </button>
                  <button onClick={() => callUser('voice')} className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center gap-1 text-white text-[11px] font-medium">
                    <Phone size={17} className="text-emerald-400" /> Voice
                  </button>
                  <button onClick={() => callUser('video')} className="py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center gap-1 text-white text-[11px] font-medium">
                    <Video size={17} className="text-sky-400" /> Video
                  </button>
                </div>
              )}

              {/* Stats info */}
              <div className="rounded-2xl bg-white/[0.04] border border-white/[0.08] divide-y divide-white/[0.07] text-xs">
                <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-white/75">
                  <Calendar size={14} className="text-white/40" />
                  <span>Joined {new Date(profile.createdAt).toLocaleDateString()}</span>
                </div>
                {profile.convId && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-white/75">
                    <ImageIcon size={14} className="text-white/40" />
                    <span>{profile.sharedMediaCount} shared photo(s) & file(s)</span>
                  </div>
                )}
                {profile.disappearHours ? (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-amber-300">
                    <Clock size={14} />
                    <span>Disappearing messages: {profile.disappearHours === 24 ? '24 hours' : '7 days'}</span>
                  </div>
                ) : null}
                {profile.mutualGroups.length > 0 && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 text-white/75">
                    <Users size={14} className="text-white/40 flex-shrink-0" />
                    <span className="truncate">Mutual groups: {profile.mutualGroups.map((g) => g.name).join(', ')}</span>
                  </div>
                )}
              </div>

              {/* Privacy & safety controls */}
              {profile._id !== me?._id && (
                <div className="space-y-1.5">
                  {profile.convId && (
                    <button
                      onClick={() => {
                        toggleMuteChat(profile.convId!);
                        toast.success(isMuted ? 'Notifications unmuted' : 'Chat muted');
                      }}
                      className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] text-xs font-medium text-white/80"
                    >
                      {isMuted ? <Bell size={15} className="text-emerald-400" /> : <BellOff size={15} className="text-white/50" />}
                      {isMuted ? 'Unmute notifications' : 'Mute notifications'}
                    </button>
                  )}
                  <button
                    onClick={toggleBlock}
                    disabled={busy}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/20 text-xs font-medium text-red-400"
                  >
                    <Ban size={15} />
                    {profile.isBlockedByMe ? `Unblock @${profile.userId}` : `Block @${profile.userId}`}
                  </button>
                  <button
                    onClick={() => setShowReport((v) => !v)}
                    className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-xs font-medium text-amber-400"
                  >
                    <Flag size={15} /> Report user to Admin
                  </button>
                </div>
              )}

              {showReport && (
                <form onSubmit={submitReport} className="space-y-2 pt-1">
                  <input
                    className="input text-xs"
                    placeholder="Reason (spam, harassment, etc.)…"
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    required
                  />
                  <button type="submit" disabled={busy} className="btn-danger w-full text-xs py-2">
                    Submit Report
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
