import React, { useEffect, useState } from 'react';
import { X, FileText, Download, Clock, Image as ImageIcon, Mic } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import Spinner from '../layout/Spinner';
import VoiceNotePlayer from './VoiceNotePlayer';

interface MediaItem {
  _id: string;
  type: 'image' | 'file';
  fileUrl: string;
  fileName: string;
  createdAt: string;
}

interface Props {
  chatId: string;
  convType: 'conversation' | 'group';
  disappearHours?: number;
  onDisappearChange?: (hours: number) => void;
  onClose: () => void;
}

export default function SharedMediaDrawer({ chatId, convType, disappearHours = 0, onDisappearChange, onClose }: Props) {
  const [items, setItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'photos' | 'files' | 'audio'>('photos');

  useEffect(() => {
    api.get(`/chats/${chatId}/media?type=${convType === 'group' ? 'group' : 'conv'}`)
      .then((r) => setItems(r.data.items || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [chatId, convType]);

  async function setTimer(hours: number) {
    try {
      await api.post(`/chats/${chatId}/disappear`, { hours });
      onDisappearChange?.(hours);
      toast.success(hours === 0 ? 'Disappearing messages turned off' : `Timer set to ${hours === 24 ? '24 hours' : '7 days'}`);
    } catch {
      toast.error('Could not update timer');
    }
  }

  const photos = items.filter((i) => i.type === 'image');
  const audios = items.filter((i) => i.type === 'file' && /voice-note|\.(webm|mp3|m4a|ogg|wav)$/i.test(i.fileName || ''));
  const files = items.filter((i) => i.type === 'file' && !audios.includes(i));

  return (
    <div className="fixed inset-0 z-[260] bg-black/75 flex justify-end" onClick={onClose}>
      <div className="w-full max-w-sm h-full glass-strong flex flex-col border-l border-glass" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-glass">
          <h3 className="text-sm font-bold text-white">Shared Media & Info</h3>
          <button onClick={onClose} className="p-1.5 rounded-xl bg-white/5 hover:bg-white/15 text-white/75"><X size={16} /></button>
        </div>

        {/* Disappearing messages setting (DMs) */}
        {convType === 'conversation' && (
          <div className="px-4 py-3 border-b border-glass">
            <div className="flex items-center gap-2 text-xs font-semibold text-white/70 mb-2">
              <Clock size={13} className="text-amber-400" /> Disappearing Messages
            </div>
            <div className="flex gap-1.5">
              {[{ h: 0, label: 'Off' }, { h: 24, label: '24h' }, { h: 168, label: '7 days' }].map((opt) => (
                <button
                  key={opt.h}
                  onClick={() => setTimer(opt.h)}
                  className={`flex-1 py-1.5 rounded-xl text-xs font-semibold ${
                    disappearHours === opt.h ? 'bg-amber-500 text-black' : 'bg-white/[0.06] text-white/65'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 p-2 border-b border-glass">
          {([
            { id: 'photos', icon: <ImageIcon size={13} />, label: `Photos (${photos.length})` },
            { id: 'files', icon: <FileText size={13} />, label: `Files (${files.length})` },
            { id: 'audio', icon: <Mic size={13} />, label: `Voice (${audios.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`flex-1 py-2 rounded-xl text-[11px] font-semibold flex items-center justify-center gap-1 ${
                tab === t.id ? 'bg-brand-600 text-white' : 'text-white/55 hover:bg-white/5'
              }`}
            >
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-3">
          {loading ? (
            <div className="py-12 flex justify-center"><Spinner size={22} className="text-brand-400" /></div>
          ) : tab === 'photos' ? (
            photos.length === 0 ? <p className="text-center text-xs text-white/40 py-10">No photos shared yet</p> : (
              <div className="grid grid-cols-3 gap-1.5">
                {photos.map((p) => (
                  <a key={p._id} href={p.fileUrl} target="_blank" rel="noreferrer" className="aspect-square rounded-xl overflow-hidden bg-white/5">
                    <img src={p.fileUrl} alt={p.fileName} className="w-full h-full object-cover" loading="lazy" />
                  </a>
                ))}
              </div>
            )
          ) : tab === 'files' ? (
            files.length === 0 ? <p className="text-center text-xs text-white/40 py-10">No files shared yet</p> : (
              <div className="space-y-2">
                {files.map((f) => (
                  <a key={f._id} href={f.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.05] hover:bg-white/[0.10]">
                    <FileText size={17} className="text-brand-400 flex-shrink-0" />
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-semibold text-white truncate">{f.fileName}</p>
                      <p className="text-[10px] text-white/40">{new Date(f.createdAt).toLocaleDateString()}</p>
                    </div>
                    <Download size={14} className="text-white/60" />
                  </a>
                ))}
              </div>
            )
          ) : (
            audios.length === 0 ? <p className="text-center text-xs text-white/40 py-10">No voice notes yet</p> : (
              <div className="space-y-2.5">
                {audios.map((a) => (
                  <div key={a._id} className="p-2.5 rounded-2xl bg-white/[0.05]">
                    <p className="text-[10px] text-white/45 mb-1.5">{new Date(a.createdAt).toLocaleString()}</p>
                    <VoiceNotePlayer src={a.fileUrl} compact />
                  </div>
                ))}
              </div>
            )
          )}
        </div>
      </div>
    </div>
  );
}
