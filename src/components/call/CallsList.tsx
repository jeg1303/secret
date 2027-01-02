import React, { useEffect, useState } from 'react';
import {
  Phone,
  Video,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  RefreshCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { callsApi, conversationsApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import { formatConvTime } from '../../lib/utils';
import { formatCallDuration } from '../../lib/fileUpload';
import { unlockAudio } from '../../lib/notifications';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { CallLog } from '../../types';

type Filter = 'all' | 'missed' | 'voice' | 'video';

export default function CallsList() {
  const { setPendingCall, setActiveConv, updateConversation } = useAppStore();
  const [logs, setLogs] = useState<CallLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<Filter>('all');

  async function loadLogs() {
    setLoading(true);
    try {
      const r = await callsApi.getLogs();
      setLogs(r.data.calls || []);
    } catch {
      toast.error('Failed to load call logs');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadLogs();
  }, []);

  async function callBack(log: CallLog, type: 'voice' | 'video') {
    unlockAudio();
    let convId = log.convId || '';
    if (!convId) {
      try {
        const r = await conversationsApi.getOrCreate(log.otherUser._id);
        updateConversation(r.data);
        convId = r.data._id;
      } catch {
        toast.error('Could not start call');
        return;
      }
    }
    setActiveConv(convId);
    setPendingCall({
      type,
      convId,
      remoteUser: {
        id: log.otherUser._id,
        name: log.otherUser.name,
        avatar: log.otherUser.avatar,
      },
      direction: 'outgoing',
    });
  }

  const filtered = logs.filter((l) => {
    if (filter === 'missed') return ['missed', 'no-answer', 'declined', 'busy'].includes(l.status);
    if (filter === 'voice') return l.callType === 'voice';
    if (filter === 'video') return l.callType === 'video';
    return true;
  });

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <img src="/icons/icon-192.png" alt="NIRO" className="md:hidden w-7 h-7 rounded-lg object-cover flex-shrink-0" />
            <h2 className="text-base font-bold text-white">Calls</h2>
          </div>
          <button
            onClick={loadLogs}
            className="p-2 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-white/70"
            title="Refresh"
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>

        {/* Filter pills */}
        <div className="flex gap-1.5 overflow-x-auto scrollbar-hide pb-0.5">
          {(['all', 'missed', 'voice', 'video'] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold capitalize whitespace-nowrap transition-colors ${
                filter === f
                  ? 'bg-brand-600 text-white'
                  : 'bg-white/[0.06] text-white/55 hover:text-white'
              }`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
        {loading && logs.length === 0 ? (
          <div className="flex items-center justify-center py-12">
            <Spinner size={22} className="text-brand-400" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 px-4">
            <div className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center bg-brand-500/10 border border-brand-500/20">
              <Phone size={24} className="text-brand-400" />
            </div>
            <p className="text-sm text-white/60 font-medium">No calls yet</p>
            <p className="text-xs text-white/35 mt-1">Your voice & video call history will appear here</p>
          </div>
        ) : (
          filtered.map((log) => {
            const isMissed = ['missed', 'no-answer', 'declined', 'busy'].includes(log.status);
            return (
              <div
                key={log._id}
                className="flex items-center gap-3 px-3 py-2.5 rounded-2xl conv-item"
              >
                <Avatar name={log.otherUser.name} avatar={log.otherUser.avatar} id={log.otherUser._id} size="sm" />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className={`text-sm font-semibold truncate ${isMissed && log.direction === 'incoming' ? 'text-red-400' : 'text-white'}`}>
                      {log.otherUser.name}
                    </span>
                    <span className="text-[10px] font-mono text-white/35 truncate">@{log.otherUser.userId}</span>
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-white/45">
                    {isMissed ? (
                      <PhoneMissed size={12} className="text-red-400 flex-shrink-0" />
                    ) : log.direction === 'outgoing' ? (
                      <PhoneOutgoing size={12} className="text-emerald-400 flex-shrink-0" />
                    ) : (
                      <PhoneIncoming size={12} className="text-brand-400 flex-shrink-0" />
                    )}
                    <span className="capitalize truncate">
                      {log.status === 'completed'
                        ? `${log.callType} • ${formatCallDuration(log.duration)}`
                        : `${log.status.replace('-', ' ')}`}
                    </span>
                    <span className="text-white/25">•</span>
                    <span className="text-[10px] flex-shrink-0">{formatConvTime(log.startedAt)}</span>
                  </div>
                </div>
                <div className="flex items-center gap-1 flex-shrink-0">
                  <button
                    onClick={() => callBack(log, 'voice')}
                    className="p-2 rounded-xl bg-white/[0.06] hover:bg-emerald-500/20 text-white/70 hover:text-emerald-400 transition-colors"
                    title="Voice call back"
                  >
                    <Phone size={15} />
                  </button>
                  <button
                    onClick={() => callBack(log, 'video')}
                    className="p-2 rounded-xl bg-white/[0.06] hover:bg-brand-500/20 text-white/70 hover:text-brand-400 transition-colors"
                    title="Video call back"
                  >
                    <Video size={15} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
