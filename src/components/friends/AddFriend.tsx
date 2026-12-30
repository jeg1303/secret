import React, { useState } from 'react';
import { Search, UserPlus, Check, User } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { usersApi, friendsApi } from '../../lib/api';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { User as UserType } from '../../types';

export default function AddFriend() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<UserType | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [notFound, setNotFound] = useState(false);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setResult(null);
    setSent(false);
    setNotFound(false);
    try {
      const r = await usersApi.search(query.trim());
      setResult(r.data);
    } catch (err: unknown) {
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 404) setNotFound(true);
      else toast.error('Search failed');
    } finally {
      setLoading(false);
    }
  }

  async function sendRequest() {
    if (!result) return;
    try {
      await friendsApi.sendRequest(result.userId);
      setSent(true);
      toast.success(`Friend request sent to ${result.name}!`);
    } catch (err: unknown) {
      const msg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error || 'Failed to send request';
      toast.error(msg);
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <h2 className="text-base font-bold text-surface-900 dark:text-surface-50 mb-1">Add Friend</h2>
        <p className="text-xs text-surface-400 mb-5">Search by unique User ID to find and add friends.</p>

        <form onSubmit={handleSearch} className="space-y-3">
          <div className="relative">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400" />
            <input
              className="input pl-9"
              placeholder="Enter User ID (e.g. nnp_abc123…)"
              value={query}
              onChange={(e) => { setQuery(e.target.value); setResult(null); setSent(false); setNotFound(false); }}
              spellCheck={false}
            />
          </div>
          <button type="submit" disabled={loading || !query.trim()} className="btn-primary w-full flex items-center justify-center gap-2">
            {loading ? <Spinner size={16} className="text-white" /> : <Search size={16} />}
            Search
          </button>
        </form>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <AnimatePresence>
          {notFound && (
            <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
              className="text-center py-10">
              <User size={40} className="mx-auto text-surface-300 dark:text-surface-600 mb-3" />
              <p className="text-sm font-medium text-surface-500">User not found</p>
              <p className="text-xs text-surface-400 mt-1">Make sure the User ID is correct.</p>
            </motion.div>
          )}

          {result && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              className="card p-5 mt-2"
            >
              <div className="flex items-center gap-4 mb-4">
                <Avatar name={result.name} avatar={result.avatar} id={result._id} size="lg" />
                <div>
                  <div className="text-base font-bold text-surface-900 dark:text-surface-50">{result.name}</div>
                  <div className="text-xs text-surface-400 mt-0.5 font-mono">{result.userId}</div>
                  {result.bio && (
                    <div className="text-sm text-surface-500 mt-1">{result.bio}</div>
                  )}
                </div>
              </div>
              <button
                onClick={sendRequest}
                disabled={sent}
                className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl font-semibold text-sm transition-all ${
                  sent
                    ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 cursor-default'
                    : 'btn-primary'
                }`}
              >
                {sent ? (
                  <><Check size={16} /> Request Sent</>
                ) : (
                  <><UserPlus size={16} /> Send Friend Request</>
                )}
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {!result && !notFound && !loading && (
          <div className="text-center py-12 px-4">
            <div className="w-16 h-16 mx-auto bg-brand-500/10 rounded-2xl flex items-center justify-center mb-4">
              <UserPlus size={28} className="text-brand-500" />
            </div>
            <p className="text-sm font-medium text-surface-500">Find by User ID</p>
            <p className="text-xs text-surface-400 mt-1">Email addresses are never exposed. User IDs keep everyone private.</p>
          </div>
        )}
      </div>
    </div>
  );
}
