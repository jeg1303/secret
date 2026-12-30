import React, { useEffect, useState } from 'react';
import { Hash, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { groupsApi, friendsApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import Avatar from '../layout/Avatar';
import Modal from '../layout/Modal';
import { formatConvTime, truncate } from '../../lib/utils';
import type { Group, User } from '../../types';

export default function GroupList() {
  const { groups, setGroups, setActiveGroup, activeGroupId, setMobilePanel } = useAppStore();
  const [loading, setLoading] = useState(false);
  const [showCreate, setShowCreate] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const r = await groupsApi.getAll();
      setGroups(r.data);
    } catch {
      toast.error('Failed to load groups');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);

  function handleSelect(id: string) {
    setActiveGroup(id);
    setMobilePanel('chat');
  }

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-surface-900 dark:text-surface-50">Groups</h2>
          <button onClick={() => setShowCreate(true)}
            className="p-1.5 rounded-lg bg-brand-500/10 text-brand-600 dark:text-brand-400 hover:bg-brand-500/20 transition-colors">
            <Plus size={16} />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4">
        {loading && <p className="text-center text-sm text-surface-400 py-8">Loading…</p>}

        {!loading && groups.length === 0 && (
          <div className="text-center py-12 px-4">
            <Hash size={40} className="mx-auto text-surface-300 dark:text-surface-600 mb-3" />
            <p className="text-sm text-surface-500">No groups yet.</p>
            <button onClick={() => setShowCreate(true)}
              className="mt-3 btn-primary text-sm py-2 px-4">
              Create a group
            </button>
          </div>
        )}

        <AnimatePresence>
          {groups.map((g) => (
            <motion.button
              key={g._id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              onClick={() => handleSelect(g._id)}
              className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl transition-all mb-0.5 text-left ${
                activeGroupId === g._id
                  ? 'bg-brand-500/10 dark:bg-brand-500/15'
                  : 'hover:bg-surface-100 dark:hover:bg-surface-800'
              }`}
            >
              <div className="w-9 h-9 bg-brand-500/15 rounded-xl flex items-center justify-center flex-shrink-0">
                {g.avatar ? (
                  <img src={g.avatar} className="w-9 h-9 rounded-xl object-cover" alt={g.name} />
                ) : (
                  <Hash size={18} className="text-brand-500" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-surface-900 dark:text-surface-100 truncate">{g.name}</span>
                  {g.lastMessage && (
                    <span className="text-[10px] text-surface-400">{formatConvTime(g.lastMessage.createdAt)}</span>
                  )}
                </div>
                <div className="text-xs text-surface-400 truncate">
                  {g.lastMessage
                    ? truncate(g.lastMessage.content, 36)
                    : `${g.members.length} members`}
                </div>
              </div>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>

      <CreateGroupModal open={showCreate} onClose={() => setShowCreate(false)} onCreated={load} />
    </div>
  );
}

function CreateGroupModal({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [friends, setFriends] = useState<User[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (open) {
      friendsApi.getFriends().then((r) => setFriends(r.data)).catch(() => {});
    }
  }, [open]);

  function toggle(id: string) {
    setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  }

  async function handleCreate() {
    if (!name.trim()) return toast.error('Group name required');
    if (selected.length === 0) return toast.error('Select at least one friend');
    setLoading(true);
    try {
      await groupsApi.create({ name: name.trim(), memberIds: selected, description });
      toast.success('Group created!');
      onCreated();
      onClose();
      setName(''); setDescription(''); setSelected([]);
    } catch {
      toast.error('Failed to create group');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Create Group">
      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">Group Name</label>
          <input className="input" placeholder="e.g. Weekend Squad" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-1.5">Description (optional)</label>
          <input className="input" placeholder="What's this group about?" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">Add Members</label>
          <div className="space-y-1 max-h-48 overflow-y-auto pr-1">
            {friends.length === 0 && <p className="text-sm text-surface-400">You need friends to create a group.</p>}
            {friends.map((f) => (
              <label key={f._id} className="flex items-center gap-3 p-2.5 rounded-xl cursor-pointer hover:bg-surface-50 dark:hover:bg-surface-800 transition-colors">
                <input type="checkbox" className="rounded accent-brand-500" checked={selected.includes(f._id)}
                  onChange={() => toggle(f._id)} />
                <Avatar name={f.name} avatar={f.avatar} id={f._id} size="xs" />
                <span className="text-sm font-medium text-surface-800 dark:text-surface-200">{f.name}</span>
              </label>
            ))}
          </div>
        </div>
        <div className="flex gap-3 pt-2">
          <button onClick={onClose} className="flex-1 btn-ghost border border-surface-200 dark:border-surface-700">Cancel</button>
          <button onClick={handleCreate} disabled={loading} className="flex-1 btn-primary">
            {loading ? 'Creating…' : 'Create Group'}
          </button>
        </div>
      </div>
    </Modal>
  );
}
