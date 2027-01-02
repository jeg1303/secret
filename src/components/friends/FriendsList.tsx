import React, { useEffect, useState } from 'react';
import { UserCheck, UserX, Clock, MessageCircle, UserMinus, UserPlus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { friendsApi, conversationsApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { getPusher } from '../../lib/pusher';
import Avatar from '../layout/Avatar';
import type { User, FriendRequest } from '../../types';

export default function FriendsList() {
  const { user, setActiveConv, setActiveSection, setMobilePanel, openUserProfile } = useAppStore();
  const [friends, setFriends] = useState<User[]>([]);
  const [requests, setRequests] = useState<FriendRequest[]>([]);
  const [tab, setTab] = useState<'friends' | 'pending'>('friends');
  const [loading, setLoading] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const [fr, rq] = await Promise.all([friendsApi.getFriends(), friendsApi.getRequests()]);
      setFriends(fr.data);
      setRequests(rq.data);
    } catch {
      toast.error('Failed to load friends');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  // Re-fetch when a friend request arrives via Pusher
  useEffect(() => {
    if (!user) return;
    const pusher = getPusher();
    const ch = pusher.subscribe(`private-user-${user._id}`);
    ch.bind('friend-request', () => load());
    return () => {
      ch.unbind('friend-request');
      pusher.unsubscribe(`private-user-${user._id}`);
    };
  }, [user]);

  async function respond(id: string, action: 'accept' | 'reject') {
    try {
      await friendsApi.respondRequest(id, action);
      toast.success(action === 'accept' ? 'Friend request accepted!' : 'Request declined');
      load();
    } catch {
      toast.error('Failed');
    }
  }

  async function openChat(friendId: string) {
    try {
      const r = await conversationsApi.getOrCreate(friendId);
      setActiveSection('chats');
      setActiveConv(r.data._id);
      setMobilePanel('chat');
    } catch {
      toast.error('Could not open chat');
    }
  }

  async function removeFriend(friendId: string) {
    if (!confirm('Remove this friend?')) return;
    try {
      await friendsApi.removeFriend(friendId);
      toast.success('Friend removed');
      load();
    } catch {
      toast.error('Failed');
    }
  }

  const incoming = requests.filter((r) => r.to === user?._id && r.status === 'pending');
  const outgoing = requests.filter((r) => r.from._id === user?._id && r.status === 'pending');

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-surface-900 dark:text-surface-50">Friends</h2>
          <button
            onClick={() => setActiveSection('add-friend')}
            className="px-2.5 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1"
          >
            <UserPlus size={13} /> Add
          </button>
        </div>
        <div className="flex p-1 bg-surface-100 dark:bg-surface-800 rounded-xl">
          {(['friends', 'pending'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-all capitalize relative ${
                tab === t
                  ? 'bg-white dark:bg-surface-700 text-surface-900 dark:text-surface-50 shadow-sm'
                  : 'text-surface-500'
              }`}
            >
              {t}
              {t === 'pending' && incoming.length > 0 && (
                <span className="absolute -top-1 -right-1 w-4 h-4 bg-brand-500 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
                  {incoming.length}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1">
        {loading && <p className="text-center text-sm text-surface-400 py-8">Loading…</p>}

        <AnimatePresence mode="popLayout">
          {tab === 'friends' && friends.map((f) => (
            <motion.div
              key={f._id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex items-center gap-3 p-3 rounded-xl hover:bg-surface-100 dark:hover:bg-surface-800 transition-colors group"
            >
              <button
                type="button"
                onClick={() => openUserProfile({ userId: f._id })}
                className="flex items-center gap-3 flex-1 min-w-0 text-left"
                title="View profile"
              >
                <Avatar name={f.name} avatar={f.avatar} id={f._id} size="sm" online={f.isOnline} />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-semibold text-surface-900 dark:text-surface-100 truncate">{f.name}</div>
                  <div className="text-xs text-surface-400 truncate">@{f.userId} • {f.isOnline ? 'Online' : 'Offline'}</div>
                </div>
              </button>
              <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                <button onClick={() => openChat(f._id)}
                  className="p-1.5 rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400 hover:bg-brand-500/20 transition-colors" title="Message">
                  <MessageCircle size={15} />
                </button>
                <button onClick={() => removeFriend(f._id)}
                  className="p-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors" title="Remove">
                  <UserMinus size={15} />
                </button>
              </div>
            </motion.div>
          ))}

          {tab === 'friends' && !loading && friends.length === 0 && (
            <div className="text-center py-12 px-4">
              <UserCheck size={40} className="mx-auto text-surface-300 dark:text-surface-600 mb-3" />
              <p className="text-sm text-surface-500">No friends yet.</p>
              <p className="text-xs text-surface-400 mt-1">Search by @username to add friends.</p>
            </div>
          )}

          {tab === 'pending' && (
            <>
              {incoming.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide px-1 mb-2">Incoming</p>
                  {incoming.map((r) => (
                    <motion.div key={r._id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }}
                      className="flex items-center gap-3 p-3 rounded-xl bg-brand-500/5 dark:bg-brand-500/10 mb-1">
                      <button
                        type="button"
                        onClick={() => openUserProfile({ userId: r.from._id, requestId: r._id, onResponded: load })}
                        className="flex items-center gap-3 flex-1 min-w-0 text-left"
                        title="View profile before accepting"
                      >
                        <Avatar name={r.from.name} avatar={r.from.avatar} id={r.from._id} size="sm" />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-semibold text-surface-900 dark:text-surface-100 truncate">{r.from.name}</div>
                          <div className="text-xs text-brand-400 truncate">Tap to view profile</div>
                        </div>
                      </button>
                      <div className="flex gap-1">
                        <button onClick={() => respond(r._id, 'accept')}
                          className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-900/20 text-emerald-600 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 transition-colors">
                          <UserCheck size={15} />
                        </button>
                        <button onClick={() => respond(r._id, 'reject')}
                          className="p-1.5 rounded-lg bg-red-50 dark:bg-red-900/20 text-red-500 hover:bg-red-100 dark:hover:bg-red-900/40 transition-colors">
                          <UserX size={15} />
                        </button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}

              {outgoing.length > 0 && (
                <div className="mt-3">
                  <p className="text-xs font-semibold text-surface-400 uppercase tracking-wide px-1 mb-2">Sent</p>
                  {outgoing.map((r) => (
                    <div key={r._id} className="flex items-center gap-3 p-3 rounded-xl mb-1">
                      <div className="w-9 h-9 rounded-full bg-surface-200 dark:bg-surface-700 flex items-center justify-center">
                        <Clock size={16} className="text-surface-400" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm text-surface-700 dark:text-surface-300">Request pending</div>
                        <div className="text-xs text-surface-400">to User {r.to}</div>
                      </div>
                      <span className="text-xs bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 px-2 py-0.5 rounded-full font-medium">Pending</span>
                    </div>
                  ))}
                </div>
              )}

              {incoming.length === 0 && outgoing.length === 0 && !loading && (
                <div className="text-center py-12 px-4">
                  <Clock size={40} className="mx-auto text-surface-300 dark:text-surface-600 mb-3" />
                  <p className="text-sm text-surface-500">No pending requests.</p>
                </div>
              )}
            </>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
