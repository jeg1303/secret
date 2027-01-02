import React, { useEffect, useState } from 'react';
import { Send, Trash2, Paperclip, Bookmark } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet from '../layout/GlassSheet';
import api from '../../lib/api';
import { prepareFileForUpload } from '../../lib/fileUpload';
import Spinner from '../layout/Spinner';

interface SavedNote {
  _id: string;
  content: string;
  type: 'text' | 'image' | 'file';
  fileUrl: string;
  fileName: string;
  createdAt: string;
}

export default function SavedNotesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [notes, setNotes] = useState<SavedNote[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const r = await api.get('/notes');
      setNotes(r.data.notes || []);
    } catch {}
  }

  useEffect(() => {
    if (open) load();
  }, [open]);

  async function sendNote(e?: React.FormEvent) {
    e?.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try {
      const r = await api.post('/notes', { content: text.trim() });
      setNotes((prev) => [...prev, r.data.note]);
      setText('');
    } catch {
      toast.error('Failed to save note');
    } finally {
      setBusy(false);
    }
  }

  async function uploadNote(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    setBusy(true);
    try {
      const prep = await prepareFileForUpload(f);
      const r = await api.post('/notes', { file: prep.file, fileName: prep.fileName, fileType: prep.fileType, content: '' });
      setNotes((prev) => [...prev, r.data.note]);
      toast.success('Saved to your notes!');
    } catch {
      toast.error('Upload failed');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  async function del(id: string) {
    try {
      await api.delete(`/notes/${id}`);
      setNotes((prev) => prev.filter((n) => n._id !== id));
    } catch {}
  }

  return (
    <GlassSheet open={open} onClose={onClose} title="Saved Notes" subtitle="Private self-chat visible only to you">
      <div className="flex flex-col h-[62vh]">
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {notes.length === 0 ? (
            <div className="text-center py-12 text-white/45">
              <Bookmark size={32} className="mx-auto mb-2 text-brand-400" />
              <p className="text-xs">Save links, ideas, photos & reminders privately here.</p>
            </div>
          ) : (
            notes.map((n) => (
              <div key={n._id} className="flex justify-end group">
                <div className="message-bubble-out max-w-[85%] relative pr-8">
                  {n.type === 'image' ? (
                    <img src={n.fileUrl} alt={n.fileName} className="rounded-xl max-h-48 object-cover mb-1" />
                  ) : n.type === 'file' ? (
                    <a href={n.fileUrl} target="_blank" rel="noreferrer" className="underline text-xs">{n.fileName}</a>
                  ) : (
                    <p className="text-xs whitespace-pre-wrap break-words">{n.content}</p>
                  )}
                  <p className="text-[9px] opacity-65 mt-1">{new Date(n.createdAt).toLocaleString()}</p>
                  <button
                    onClick={() => del(n._id)}
                    className="absolute top-2 right-2 opacity-60 hover:opacity-100"
                    title="Delete note"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <form onSubmit={sendNote} className="p-3 border-t border-glass flex items-center gap-2">
          <label className="glass-pill-btn w-9 h-9 rounded-full flex items-center justify-center cursor-pointer flex-shrink-0 text-white/75">
            <Paperclip size={15} />
            <input type="file" className="hidden" onChange={uploadNote} />
          </label>
          <input
            className="input rounded-full py-2 text-xs flex-1"
            placeholder="Write a private note…"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button type="submit" disabled={busy || !text.trim()} className="niro-send-orb w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0">
            {busy ? <Spinner size={15} className="text-white" /> : <Send size={15} />}
          </button>
        </form>
      </div>
    </GlassSheet>
  );
}
