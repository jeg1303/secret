import React, { useEffect, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import api from '../../lib/api';

const previewCache = new Map<string, { title: string; description: string; image: string; domain: string } | null>();

export function extractFirstUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s<>"')]+/i);
  return m ? m[0] : null;
}

export default function LinkPreviewCard({ url }: { url: string }) {
  const [meta, setMeta] = useState<{ title: string; description: string; image: string; domain: string } | null>(
    () => previewCache.get(url) ?? null
  );

  useEffect(() => {
    if (previewCache.has(url)) {
      setMeta(previewCache.get(url) ?? null);
      return;
    }
    let alive = true;
    api.get(`/link-preview?url=${encodeURIComponent(url)}`)
      .then((r) => {
        const d = r.data;
        const next = d && (d.title || d.description || d.image) ? d : null;
        previewCache.set(url, next);
        if (alive) setMeta(next);
      })
      .catch(() => {
        previewCache.set(url, null);
      });
    return () => { alive = false; };
  }, [url]);

  if (!meta) return null;

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      onClick={(e) => e.stopPropagation()}
      className="mt-2 block rounded-xl overflow-hidden bg-black/25 border border-white/15 hover:opacity-95 max-w-[260px]"
    >
      {meta.image && (
        <img src={meta.image} alt={meta.title} className="w-full h-28 object-cover" loading="lazy" />
      )}
      <div className="p-2.5">
        <p className="text-[10px] opacity-70 flex items-center gap-1 truncate">
          <ExternalLink size={10} /> {meta.domain}
        </p>
        {meta.title && <p className="text-xs font-bold leading-snug line-clamp-2 mt-0.5">{meta.title}</p>}
        {meta.description && <p className="text-[10px] opacity-75 line-clamp-2 mt-0.5">{meta.description}</p>}
      </div>
    </a>
  );
}
