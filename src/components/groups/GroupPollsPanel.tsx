import React, { useEffect, useState } from 'react';
import { X, Plus, BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../lib/api';
import Spinner from '../layout/Spinner';
import type { GroupPoll } from '../../types';

interface Props {
  groupId: string;
  onClose: () => void;
}

export default function GroupPollsPanel({ groupId, onClose }: Props) {
  const [polls, setPolls] = useState<GroupPoll[]>([]);
  const [loading, setLoading] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [saving, setSaving] = useState(false);

  async function load() {
    try {
      const r = await api.get(`/groups/${groupId}/polls`);
      setPolls(r.data.polls || []);
    } catch {
      toast.error('Failed to load polls');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);

  async function createPoll(e: React.FormEvent) {
    e.preventDefault();
    const validOpts = options.map((o) => o.trim()).filter(Boolean);
    if (!question.trim() || validOpts.length < 2) {
      toast.error('Enter a question and at least 2 options');
      return;
    }
    setSaving(true);
    try {
      const r = await api.post(`/groups/${groupId}/polls`, { question: question.trim(), options: validOpts });
      setPolls(r.data.polls || []);
      setShowNew(false);
      setQuestion('');
      setOptions(['', '']);
      toast.success('Poll created!');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to create poll'));
    } finally {
      setSaving(false);
    }
  }

  async function vote(pollId: string, optionIndex: number) {
    try {
      const r = await api.post(`/groups/${groupId}/polls/${pollId}/vote`, { optionIndex });
      setPolls(r.data.polls || []);
    } catch {
      toast.error('Vote failed');
    }
  }

  return (
    <div className="fixed inset-0 z-[260] bg-black/75 flex items-center justify-center p-4" onClick={onClose}>
      <div className="card w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BarChart3 size={16} className="text-brand-400" /> Group Polls
          </h3>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowNew((v) => !v)}
              className="px-2.5 py-1 rounded-lg bg-brand-600 text-white text-xs font-semibold flex items-center gap-1"
            >
              <Plus size={13} /> New
            </button>
            <button onClick={onClose} className="text-white/50 hover:text-white"><X size={18} /></button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {showNew && (
            <form onSubmit={createPoll} className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.10] space-y-2.5">
              <input className="input text-xs" placeholder="Ask a question…" value={question} onChange={(e) => setQuestion(e.target.value)} required />
              {options.map((o, i) => (
                <input
                  key={i}
                  className="input text-xs"
                  placeholder={`Option ${i + 1}`}
                  value={o}
                  onChange={(e) => setOptions((arr) => arr.map((x, idx) => (idx === i ? e.target.value : x)))}
                />
              ))}
              {options.length < 6 && (
                <button type="button" onClick={() => setOptions((arr) => [...arr, ''])} className="text-xs text-brand-400 hover:underline">
                  + Add option
                </button>
              )}
              <button type="submit" disabled={saving} className="btn-primary w-full text-xs py-2 flex items-center justify-center gap-1.5">
                {saving && <Spinner size={13} className="text-white" />} Create Poll
              </button>
            </form>
          )}

          {loading ? (
            <div className="py-10 flex justify-center"><Spinner size={22} className="text-brand-400" /></div>
          ) : polls.length === 0 ? (
            <p className="text-center text-xs text-white/40 py-10">No polls yet — create one to vote together!</p>
          ) : (
            polls.map((poll) => (
              <div key={poll._id} className="p-3.5 rounded-2xl bg-white/[0.04] border border-white/[0.08] space-y-2">
                <div>
                  <p className="text-sm font-bold text-white">{poll.question}</p>
                  <p className="text-[10px] text-white/40">by {poll.creatorName} • {poll.totalVotes} vote(s)</p>
                </div>
                <div className="space-y-1.5">
                  {poll.options.map((opt, idx) => {
                    const pct = poll.totalVotes > 0 ? Math.round((opt.count / poll.totalVotes) * 100) : 0;
                    const mine = poll.myVote === idx;
                    return (
                      <button
                        key={idx}
                        onClick={() => vote(poll._id, idx)}
                        className={`relative w-full text-left px-3 py-2 rounded-xl overflow-hidden border text-xs transition-colors ${
                          mine ? 'border-brand-400 text-white font-semibold' : 'border-white/10 text-white/80 hover:border-white/25'
                        }`}
                      >
                        <div className="absolute inset-y-0 left-0 bg-brand-500/25 transition-all" style={{ width: `${pct}%` }} />
                        <div className="relative flex justify-between gap-2">
                          <span>{mine ? '✓ ' : ''}{opt.label}</span>
                          <span className="font-mono opacity-80">{pct}% ({opt.count})</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
