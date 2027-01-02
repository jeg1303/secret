import React, { useEffect, useState } from 'react';
import { Search, UserPlus, Check, User, Clock, AtSign } from 'lucide-react';
import toast from 'react-hot-toast';
import { usersApi, friendsApi, getErrorMessage } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';

interface SearchResultUser {
  _id: string;
  userId: string;
  name: string;
  bio?: string;
  avatar?: string;
  isOnline?: boolean;
  isFriend?: boolean;
  requestPending?: boolean;
}

export default function AddFriend() {
  const openUserProfile = useAppStore((s) => s.openUserProfile);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResultUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingFor, setSendingFor] = useState<string | null>(null);

  // Live search by @username or display name
  useEffect(() => {
    const clean = query.trim().replace(/^@+/, '');
    if (!clean) {
      setResults([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const r = await usersApi.searchMany(clean);
        setResults(r.data.users || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 280);
    return () => clearTimeout(t);
  }, [query]);

  async function sendRequest(u: SearchResultUser) {
    setSendingFor(u._id);
    try {
      await friendsApi.sendRequest(u.userId);
      setResults((prev) =>
        prev.map((x) => (x._id === u._id ? { ...x, requestPending: true } : x))
      );
      toast.success(`Friend request sent to @${u.userId}!`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to send request'));
    } finally {
      setSendingFor(null);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h2 className="text-base font-bold text-white mb-1">Add Friend</h2>
        <p className="text-xs text-white/45 mb-4">Search by unique @username to send a friend request.</p>

        <div className="relative">
          <AtSign size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/35" />
          <input
            className="input pl-9 pr-9 lowercase"
            placeholder="Search @username…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            spellCheck={false}
            autoCapitalize="none"
          />
          {loading ? (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <Spinner size={15} className="text-brand-400" />
            </div>
          ) : (
            <Search size={14} className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30" />
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-1.5">
        {!query.trim() && (
          <div className="text-center py-12 px-4">
            <div className="w-14 h-14 mx-auto bg-brand-500/10 border border-brand-500/20 rounded-2xl flex items-center justify-center mb-3">
              <UserPlus size={26} className="text-brand-400" />
            </div>
            <p className="text-sm font-medium text-white/65">Find friends by @username</p>
            <p className="text-xs text-white/40 mt-1">Type any username to see matching accounts instantly.</p>
          </div>
        )}

        {query.trim() && !loading && results.length === 0 && (
          <div className="text-center py-12 px-4">
            <User size={36} className="mx-auto text-white/20 mb-2" />
            <p className="text-sm font-medium text-white/55">No user found for "@{query.trim().replace(/^@+/, '')}"</p>
            <p className="text-xs text-white/35 mt-1">Check the spelling and try again.</p>
          </div>
        )}

        {results.map((u) => (
          <div key={u._id} className="card p-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => openUserProfile({ userId: u._id })}
              className="flex items-center gap-3 flex-1 min-w-0 text-left"
              title="View profile"
            >
              <Avatar name={u.name} avatar={u.avatar} id={u._id} size="sm" online={u.isOnline} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-white truncate">{u.name}</p>
                <p className="text-xs font-mono text-brand-400 truncate">@{u.userId}</p>
                {u.bio && <p className="text-[11px] text-white/40 truncate mt-0.5">{u.bio}</p>}
              </div>
            </button>

            {u.isFriend ? (
              <span className="px-2.5 py-1.5 rounded-xl bg-emerald-500/15 text-emerald-400 text-xs font-semibold flex items-center gap-1 flex-shrink-0">
                <Check size={13} /> Friends
              </span>
            ) : u.requestPending ? (
              <span className="px-2.5 py-1.5 rounded-xl bg-amber-500/15 text-amber-300 text-xs font-semibold flex items-center gap-1 flex-shrink-0">
                <Clock size={13} /> Pending
              </span>
            ) : (
              <button
                onClick={() => sendRequest(u)}
                disabled={sendingFor === u._id}
                className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex items-center gap-1 flex-shrink-0 disabled:opacity-50"
              >
                {sendingFor === u._id ? <Spinner size={13} className="text-white" /> : <UserPlus size={13} />}
                Add
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
