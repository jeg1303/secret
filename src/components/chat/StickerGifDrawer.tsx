import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import GlassSheet from '../layout/GlassSheet';
import api from '../../lib/api';

const STICKERS = [
  '😂', '🤣', '😍', '🥰', '😎', '🥳',
  '🔥', '💯', '❤️', '💖', '✨', '🌈',
  '🙌', '👏', '🤝', '🙏', '👀', '🤔',
  '😴', '🤯', '🎉', '🚀', '☕', '🎧',
];

interface GifItem {
  id: string;
  title: string;
  url: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSelectSticker: (emoji: string) => void;
  onSelectGif: (url: string, title: string) => void;
}

export default function StickerGifDrawer({ open, onClose, onSelectSticker, onSelectGif }: Props) {
  const [tab, setTab] = useState<'stickers' | 'gifs'>('stickers');
  const [q, setQ] = useState('happy');
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [source, setSource] = useState<'giphy' | 'stickers'>('stickers');

  useEffect(() => {
    if (!open || tab !== 'gifs') return;
    const t = setTimeout(() => {
      api.get(`/gifs?q=${encodeURIComponent(q.trim() || 'happy')}`)
        .then((r) => {
          setGifs(r.data.gifs || []);
          setSource(r.data.source || 'stickers');
        })
        .catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [open, tab, q]);

  return (
    <GlassSheet open={open} onClose={onClose} title="Stickers & GIFs">
      <div className="p-4 space-y-3">
        <div className="flex gap-1.5 p-1 rounded-full bg-white/[0.06]">
          {(['stickers', 'gifs'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-1.5 rounded-full text-xs font-semibold capitalize ${
                tab === t ? 'bg-brand-600 text-white' : 'text-white/60'
              }`}
            >
              {t}
            </button>
          ))}
        </div>

        {tab === 'stickers' ? (
          <div className="grid grid-cols-6 gap-2 py-2">
            {STICKERS.map((s) => (
              <button
                key={s}
                onClick={() => { onSelectSticker(s); onClose(); }}
                className="aspect-square rounded-2xl bg-white/[0.06] hover:bg-white/[0.14] text-3xl flex items-center justify-center active:scale-90 transition-transform"
              >
                {s}
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative">
              <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" />
              <input
                className="input pl-9 py-2 text-xs rounded-full"
                placeholder="Search GIFs…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            {source === 'giphy' && gifs.length > 0 ? (
              <div className="grid grid-cols-2 gap-2">
                {gifs.map((g) => (
                  <button
                    key={g.id}
                    onClick={() => { onSelectGif(g.url, g.title); onClose(); }}
                    className="rounded-2xl overflow-hidden bg-white/5 hover:opacity-90"
                  >
                    <img src={g.url} alt={g.title} className="w-full h-28 object-cover" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : (
              <div className="text-center py-8 px-4 text-xs text-white/50">
                <p>Add <code className="text-brand-400">GIPHY_API_KEY</code> in Vercel env vars to unlock live GIF search.</p>
                <button
                  onClick={() => setTab('stickers')}
                  className="mt-3 btn-primary text-xs py-2 px-4"
                >
                  Use Stickers instead
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </GlassSheet>
  );
}
