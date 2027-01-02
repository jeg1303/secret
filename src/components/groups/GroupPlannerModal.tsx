import React, { useEffect, useState } from 'react';
import { CheckSquare, Calendar, Wallet, Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet from '../layout/GlassSheet';
import api from '../../lib/api';

interface GroupItem {
  id: string;
  kind: 'task' | 'event' | 'expense';
  title: string;
  description: string;
  amount: number;
  due_at: string | null;
  done: boolean;
  data_json: any;
  creator_name: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  groupId: string;
  memberCount: number;
}

export default function GroupPlannerModal({ open, onClose, groupId, memberCount }: Props) {
  const [items, setItems] = useState<GroupItem[]>([]);
  const [tab, setTab] = useState<'task' | 'event' | 'expense'>('task');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [splitCount, setSplitCount] = useState(Math.max(2, memberCount));
  const [dueAt, setDueAt] = useState('');

  async function load() {
    try {
      const r = await api.get(`/groups/${groupId}/items`);
      setItems(r.data.items || []);
    } catch {}
  }

  useEffect(() => {
    if (open) load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, groupId]);

  async function addItem(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      await api.post(`/groups/${groupId}/items`, {
        kind: tab,
        title: title.trim(),
        amount: tab === 'expense' ? Number(amount || 0) : 0,
        splitCount: tab === 'expense' ? Math.max(1, splitCount) : undefined,
        dueAt: tab === 'event' && dueAt ? dueAt : undefined,
      });
      setTitle('');
      setAmount('');
      setDueAt('');
      load();
      toast.success('Added!');
    } catch {
      toast.error('Failed to add item');
    }
  }

  async function toggleDone(it: GroupItem) {
    try {
      await api.patch(`/groups/${groupId}/items/${it.id}`, { done: !it.done });
      load();
    } catch {}
  }

  async function rsvp(it: GroupItem, status: 'yes' | 'maybe' | 'no') {
    try {
      await api.patch(`/groups/${groupId}/items/${it.id}`, { rsvp: status });
      load();
      toast.success(`RSVP: ${status.toUpperCase()}`);
    } catch {}
  }

  async function remove(id: string) {
    try {
      await api.delete(`/groups/${groupId}/items/${id}`);
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch {}
  }

  const visible = items.filter((x) => x.kind === tab);

  return (
    <GlassSheet open={open} onClose={onClose} title="Group Planner" subtitle="Tasks, RSVP events & split bills">
      <div className="p-4 space-y-3">
        <div className="flex gap-1 p-1 rounded-full bg-white/[0.06]">
          {([
            { id: 'task', icon: <CheckSquare size={13} />, label: 'Tasks' },
            { id: 'event', icon: <Calendar size={13} />, label: 'Events' },
            { id: 'expense', icon: <Wallet size={13} />, label: 'Split Bills' },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 py-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 ${
                tab === t.id ? 'bg-brand-600 text-white' : 'text-white/60'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <form onSubmit={addItem} className="space-y-2 p-3 rounded-2xl bg-white/[0.05] border border-white/10">
          <input className="input py-2 text-xs" placeholder={tab === 'task' ? 'Add a shared task…' : tab === 'event' ? 'Event name (e.g. Movie Night)…' : 'Expense title (e.g. Pizza)…'} value={title} onChange={(e) => setTitle(e.target.value)} required />
          {tab === 'event' && (
            <input type="datetime-local" className="input py-2 text-xs" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          )}
          {tab === 'expense' && (
            <div className="flex gap-2">
              <input type="number" step="0.01" min="0" className="input py-2 text-xs flex-1" placeholder="Total amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
              <input type="number" min="1" className="input py-2 text-xs w-24" placeholder="Split" value={splitCount} onChange={(e) => setSplitCount(Number(e.target.value))} />
            </div>
          )}
          <button type="submit" className="btn-primary w-full py-2 text-xs flex items-center justify-center gap-1">
            <Plus size={14} /> Add {tab}
          </button>
        </form>

        <div className="space-y-2">
          {visible.length === 0 ? (
            <p className="text-center text-xs text-white/45 py-8">Nothing here yet.</p>
          ) : (
            visible.map((it) => {
              const splitN = Math.max(1, Number(it.data_json?.splitCount || 2));
              const perPerson = (Number(it.amount || 0) / splitN).toFixed(2);
              const rsvpMap = it.data_json?.rsvp || {};
              const yesCount = Object.values(rsvpMap).filter((v) => v === 'yes').length;
              return (
                <div key={it.id} className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-1.5">
                  <div className="flex items-center gap-2">
                    {it.kind === 'task' && (
                      <input type="checkbox" checked={it.done} onChange={() => toggleDone(it)} className="accent-emerald-500 w-4 h-4" />
                    )}
                    <div className="flex-1 min-w-0">
                      <p className={`text-xs font-semibold text-white truncate ${it.done ? 'line-through opacity-55' : ''}`}>{it.title}</p>
                      <p className="text-[10px] text-white/45">
                        by {it.creator_name}
                        {it.due_at ? ` • ${new Date(it.due_at).toLocaleString()}` : ''}
                      </p>
                    </div>
                    <button onClick={() => remove(it.id)} className="text-white/35 hover:text-red-400 p-1"><Trash2 size={13} /></button>
                  </div>
                  {it.kind === 'expense' && (
                    <p className="text-xs text-emerald-300 font-semibold">
                      Total: {Number(it.amount).toFixed(2)} ÷ {splitN} = <b>{perPerson}</b> each
                    </p>
                  )}
                  {it.kind === 'event' && (
                    <div className="flex items-center gap-1.5 pt-1">
                      {(['yes', 'maybe', 'no'] as const).map((st) => (
                        <button key={st} onClick={() => rsvp(it, st)} className="px-2.5 py-1 rounded-full bg-white/10 hover:bg-brand-500/30 text-[10px] font-semibold uppercase text-white">
                          {st}
                        </button>
                      ))}
                      <span className="ml-auto text-[10px] text-emerald-300">{yesCount} going</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </GlassSheet>
  );
}
