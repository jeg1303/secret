import React, { useEffect, useRef, useState } from 'react';
import {
  Plus, Music, X, ChevronLeft, ChevronRight, Volume2, VolumeX,
  Eye, Trash2, Image as ImageIcon, Type, Upload, Play, Square,
} from 'lucide-react';
import toast from 'react-hot-toast';
import api, { getErrorMessage } from '../../lib/api';
import { prepareFileForUpload } from '../../lib/fileUpload';
import {
  STATUS_BACKGROUNDS,
  STATUS_SONGS,
  getStatusBgCss,
  playStatusSong,
  stopStatusSong,
} from '../../lib/statusSongs';
import { useAppStore } from '../../store/useAppStore';
import { formatConvTime } from '../../lib/utils';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import type { StatusGroup } from '../../types';

export default function StatusPanel() {
  const { user, openUserProfile } = useAppStore();
  const [groups, setGroups] = useState<StatusGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  // Create form state
  const [sType, setSType] = useState<'text' | 'image'>('text');
  const [sText, setSText] = useState('');
  const [sBg, setSBg] = useState('niro');
  const [sPhoto, setSPhoto] = useState<{ file: string; name: string } | null>(null);
  const [sSongId, setSSongId] = useState('');
  const [sCustomSong, setSCustomSong] = useState<{ file: string; name: string } | null>(null);
  const [previewSong, setPreviewSong] = useState('');
  const [posting, setPosting] = useState(false);

  // Viewer state
  const [viewing, setViewing] = useState<{ groupIdx: number; itemIdx: number } | null>(null);
  const [muted, setMuted] = useState(false);
  const customAudioRef = useRef<HTMLAudioElement>(null);
  const photoRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLInputElement>(null);

  async function loadStatuses() {
    setLoading(true);
    try {
      const r = await api.get('/statuses');
      setGroups(r.data.groups || []);
    } catch {
      toast.error('Failed to load statuses');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadStatuses();
    return () => { stopStatusSong(); };
  }, []);

  // Play song when viewing a status
  const activeGroup = viewing ? groups[viewing.groupIdx] : null;
  const activeItem = activeGroup && viewing ? activeGroup.items[viewing.itemIdx] : null;

  useEffect(() => {
    stopStatusSong();
    if (customAudioRef.current) {
      customAudioRef.current.pause();
      customAudioRef.current.currentTime = 0;
    }
    if (!activeItem) return;

    // Record view
    if (!activeGroup?.isMine) {
      api.post(`/statuses/${activeItem._id}/view`).catch(() => {});
    }

    if (!muted) {
      if (activeItem.songUrl && customAudioRef.current) {
        customAudioRef.current.src = activeItem.songUrl;
        customAudioRef.current.play().catch(() => {});
      } else if (activeItem.songId) {
        playStatusSong(activeItem.songId);
      }
    }

    const timer = setTimeout(() => {
      advanceViewer(1);
    }, 8000);
    return () => {
      clearTimeout(timer);
      stopStatusSong();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewing?.groupIdx, viewing?.itemIdx, muted]);

  function advanceViewer(delta: number) {
    if (!viewing) return;
    const g = groups[viewing.groupIdx];
    if (!g) return setViewing(null);
    const nextItem = viewing.itemIdx + delta;
    if (nextItem >= 0 && nextItem < g.items.length) {
      setViewing({ groupIdx: viewing.groupIdx, itemIdx: nextItem });
      return;
    }
    const nextGroup = viewing.groupIdx + delta;
    if (nextGroup >= 0 && nextGroup < groups.length) {
      setViewing({
        groupIdx: nextGroup,
        itemIdx: delta > 0 ? 0 : groups[nextGroup].items.length - 1,
      });
      return;
    }
    stopStatusSong();
    setViewing(null);
  }

  function closeViewer() {
    stopStatusSong();
    customAudioRef.current?.pause();
    setViewing(null);
    loadStatuses();
  }

  function togglePreview(id: string) {
    if (previewSong === id) {
      stopStatusSong();
      setPreviewSong('');
    } else {
      playStatusSong(id);
      setPreviewSong(id);
    }
  }

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const p = await prepareFileForUpload(f);
      setSPhoto({ file: p.file, name: p.fileName });
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load photo'));
    }
    e.target.value = '';
  }

  async function pickCustomSong(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.size > 2.8 * 1024 * 1024) {
      toast.error('Song clip must be under 2.8 MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setSCustomSong({ file: String(reader.result), name: f.name });
      setSSongId('');
      stopStatusSong();
      setPreviewSong('');
    };
    reader.readAsDataURL(f);
    e.target.value = '';
  }

  async function handlePost(e: React.FormEvent) {
    e.preventDefault();
    stopStatusSong();
    setPreviewSong('');
    const chosenSong = STATUS_SONGS.find((s) => s.id === sSongId);
    setPosting(true);
    try {
      await api.post('/statuses', {
        type: sType,
        text: sText.trim(),
        media: sType === 'image' ? sPhoto?.file : undefined,
        bgStyle: sBg,
        songId: sCustomSong ? '' : sSongId,
        songTitle: sCustomSong ? sCustomSong.name.replace(/\.[^.]+$/, '') : chosenSong ? `${chosenSong.title} • ${chosenSong.artist}` : '',
        songAudio: sCustomSong?.file,
        songAudioName: sCustomSong?.name,
      });
      toast.success('Status posted! Visible for 24h');
      setShowCreate(false);
      setSText('');
      setSPhoto(null);
      setSSongId('');
      setSCustomSong(null);
      loadStatuses();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to post status'));
    } finally {
      setPosting(false);
    }
  }

  async function handleDelete(itemId: string) {
    try {
      await api.delete(`/statuses/${itemId}`);
      toast.success('Status deleted');
      closeViewer();
    } catch {
      toast.error('Delete failed');
    }
  }

  const myGroup = groups.find((g) => g.isMine);
  const friendGroups = groups.filter((g) => !g.isMine);

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-5 pb-3 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <img src="/icons/icon-192.png" alt="NIRO" className="md:hidden w-7 h-7 rounded-lg object-cover" />
          <div>
            <h2 className="text-base font-bold text-white">Status</h2>
            <p className="text-[11px] text-white/40">24h stories with music</p>
          </div>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="px-3 py-1.5 rounded-xl btn-primary text-xs flex items-center gap-1"
        >
          <Plus size={14} /> Add
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-3 pb-4 space-y-3">
        {/* My status card */}
        <div className="card p-3 flex items-center gap-3">
          <button
            onClick={() => {
              if (myGroup) setViewing({ groupIdx: groups.indexOf(myGroup), itemIdx: 0 });
              else setShowCreate(true);
            }}
            className={`relative rounded-full p-0.5 ${myGroup ? 'bg-gradient-to-tr from-cyan-400 to-violet-500' : 'bg-white/15'}`}
          >
            <Avatar name={user?.name || 'Me'} avatar={user?.avatar} id={user?._id} size="md" />
            {!myGroup && (
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-brand-600 border-2 border-black flex items-center justify-center text-white">
                <Plus size={11} />
              </span>
            )}
          </button>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-white">My Status</p>
            <p className="text-xs text-white/45 truncate">
              {myGroup
                ? `${myGroup.items.length} update(s) • ${myGroup.items[myGroup.items.length - 1].viewsCount} views`
                : 'Tap + to share a photo or thought with a song'}
            </p>
          </div>
          <button
            onClick={() => setShowCreate(true)}
            className="p-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white/80"
          >
            <Plus size={16} />
          </button>
        </div>

        <p className="text-[11px] font-semibold text-white/40 uppercase tracking-wide px-1 pt-1">Friends' Updates</p>

        {loading ? (
          <div className="py-12 flex justify-center"><Spinner size={22} className="text-brand-400" /></div>
        ) : friendGroups.length === 0 ? (
          <div className="text-center py-12 px-4">
            <Music size={34} className="mx-auto text-white/20 mb-2" />
            <p className="text-sm text-white/55">No friend statuses yet</p>
            <p className="text-xs text-white/35 mt-1">Statuses disappear automatically after 24 hours.</p>
          </div>
        ) : (
          friendGroups.map((g) => {
            const latest = g.items[g.items.length - 1];
            const idx = groups.indexOf(g);
            return (
              <button
                key={g.user._id}
                onClick={() => setViewing({ groupIdx: idx, itemIdx: 0 })}
                className="w-full flex items-center gap-3 p-2.5 rounded-2xl conv-item text-left"
              >
                <div className={`p-0.5 rounded-full ${g.hasUnseen ? 'bg-gradient-to-tr from-cyan-400 via-brand-500 to-fuchsia-500' : 'bg-white/20'}`}>
                  <Avatar name={g.user.name} avatar={g.user.avatar} id={g.user._id} size="md" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-white truncate">{g.user.name}</p>
                  <p className="text-xs text-white/45 flex items-center gap-1 truncate">
                    {latest.songTitle && <Music size={11} className="text-brand-400 flex-shrink-0" />}
                    <span className="truncate">{latest.songTitle || formatConvTime(latest.createdAt)}</span>
                  </p>
                </div>
                <span className="text-[10px] text-white/35">{formatConvTime(latest.createdAt)}</span>
              </button>
            );
          })
        )}
      </div>

      {/* Create Status Modal */}
      {showCreate && (
        <div className="fixed inset-0 z-[260] bg-black/85 flex items-center justify-center p-4">
          <div className="card w-full max-w-sm max-h-[90vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
              <h3 className="text-sm font-bold text-white">New Status (24h)</h3>
              <button onClick={() => { stopStatusSong(); setPreviewSong(''); setShowCreate(false); }} className="text-white/50 hover:text-white"><X size={18} /></button>
            </div>

            <form onSubmit={handlePost} className="overflow-y-auto p-4 space-y-3.5">
              {/* Type switch */}
              <div className="flex gap-2 p-1 rounded-xl bg-white/[0.05]">
                <button type="button" onClick={() => setSType('text')} className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${sType === 'text' ? 'bg-brand-600 text-white' : 'text-white/55'}`}>
                  <Type size={14} /> Text
                </button>
                <button type="button" onClick={() => setSType('image')} className={`flex-1 py-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 ${sType === 'image' ? 'bg-brand-600 text-white' : 'text-white/55'}`}>
                  <ImageIcon size={14} /> Photo
                </button>
              </div>

              {sType === 'text' ? (
                <>
                  <div
                    className="rounded-2xl p-5 min-h-[150px] flex items-center justify-center text-center"
                    style={{ background: getStatusBgCss(sBg) }}
                  >
                    <textarea
                      className="w-full bg-transparent text-white placeholder-white/60 text-center text-lg font-bold resize-none focus:outline-none"
                      placeholder="What's on your mind?"
                      rows={3}
                      maxLength={240}
                      value={sText}
                      onChange={(e) => setSText(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex gap-2 justify-center">
                    {STATUS_BACKGROUNDS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setSBg(b.id)}
                        className={`w-7 h-7 rounded-full border-2 ${sBg === b.id ? 'border-white scale-110' : 'border-transparent'}`}
                        style={{ background: b.css }}
                        title={b.label}
                      />
                    ))}
                  </div>
                </>
              ) : (
                <div className="space-y-2.5">
                  <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={pickPhoto} />
                  {sPhoto ? (
                    <div className="relative rounded-2xl overflow-hidden">
                      <img src={sPhoto.file} alt="status preview" className="w-full max-h-56 object-cover" />
                      <button type="button" onClick={() => setSPhoto(null)} className="absolute top-2 right-2 p-1.5 rounded-full bg-black/70 text-white"><X size={14} /></button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => photoRef.current?.click()} className="w-full py-10 rounded-2xl border-2 border-dashed border-white/20 text-white/60 hover:text-white flex flex-col items-center gap-2 text-xs">
                      <ImageIcon size={24} /> Tap to choose a photo
                    </button>
                  )}
                  <input className="input text-xs" placeholder="Add a caption (optional)…" value={sText} onChange={(e) => setSText(e.target.value)} />
                </div>
              )}

              {/* Song Picker */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-white/70 flex items-center gap-1.5">
                    <Music size={13} className="text-brand-400" /> Add a Song
                  </span>
                  <button type="button" onClick={() => audioRef.current?.click()} className="text-[11px] text-brand-400 hover:underline flex items-center gap-1">
                    <Upload size={11} /> Upload MP3
                  </button>
                  <input ref={audioRef} type="file" accept="audio/*" className="hidden" onChange={pickCustomSong} />
                </div>

                {sCustomSong && (
                  <div className="mb-2 flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
                    <span className="truncate">🎵 {sCustomSong.name}</span>
                    <button type="button" onClick={() => setSCustomSong(null)}><X size={13} /></button>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5">
                  {STATUS_SONGS.map((song) => {
                    const selected = !sCustomSong && sSongId === song.id;
                    const playing = previewSong === song.id;
                    return (
                      <div
                        key={song.id}
                        className={`flex items-center gap-1.5 px-2.5 py-2 rounded-xl border text-left transition-colors ${
                          selected
                            ? 'bg-brand-600/25 border-brand-400 text-white'
                            : 'bg-white/[0.04] border-white/[0.08] text-white/75'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => togglePreview(song.id)}
                          className="w-6 h-6 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0"
                        >
                          {playing ? <Square size={9} fill="currentColor" /> : <Play size={10} fill="currentColor" />}
                        </button>
                        <button
                          type="button"
                          onClick={() => { setSCustomSong(null); setSSongId(selected ? '' : song.id); }}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="text-[11px] font-semibold truncate">{song.emoji} {song.title}</div>
                          <div className="text-[9px] opacity-60 truncate">{song.artist}</div>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <button
                type="submit"
                disabled={posting || (sType === 'image' && !sPhoto) || (sType === 'text' && !sText.trim())}
                className="btn-primary w-full flex items-center justify-center gap-2"
              >
                {posting && <Spinner size={15} className="text-white" />} Post Status
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Full-Screen Story Viewer */}
      {viewing && activeGroup && activeItem && (
        <div
          className="keep-dark fixed inset-0 z-[320] flex flex-col text-white"
          style={{
            background: activeItem.type === 'text' ? getStatusBgCss(activeItem.bgStyle) : '#000000',
            paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
            paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
          }}
        >
          <audio ref={customAudioRef} loop className="hidden" />

          {/* Progress bars */}
          <div className="flex gap-1 px-3 mb-3">
            {activeGroup.items.map((it, i) => (
              <div key={it._id} className="flex-1 h-1 rounded-full bg-white/25 overflow-hidden">
                <div
                  className="h-full bg-white rounded-full transition-all"
                  style={{ width: i < viewing.itemIdx ? '100%' : i === viewing.itemIdx ? '100%' : '0%' }}
                />
              </div>
            ))}
          </div>

          {/* Header */}
          <div className="flex items-center gap-3 px-4 mb-2 z-10">
            <button
              onClick={() => { closeViewer(); openUserProfile({ userId: activeGroup.user._id }); }}
              className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
            >
              <Avatar name={activeGroup.user.name} avatar={activeGroup.user.avatar} id={activeGroup.user._id} size="sm" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-white truncate">{activeGroup.user.name}</p>
                <p className="text-[11px] text-white/70">{formatConvTime(activeItem.createdAt)}</p>
              </div>
            </button>

            {(activeItem.songId || activeItem.songUrl) && (
              <button onClick={() => setMuted((m) => !m)} className="p-2 rounded-full bg-black/40 text-white">
                {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
            )}
            {activeGroup.isMine && (
              <button onClick={() => handleDelete(activeItem._id)} className="p-2 rounded-full bg-black/40 text-red-400">
                <Trash2 size={17} />
              </button>
            )}
            <button onClick={closeViewer} className="p-2 rounded-full bg-black/40 text-white">
              <X size={20} />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 relative flex items-center justify-center px-6 overflow-hidden">
            <button onClick={() => advanceViewer(-1)} className="absolute left-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/30 text-white/80 z-10">
              <ChevronLeft size={22} />
            </button>
            <button onClick={() => advanceViewer(1)} className="absolute right-2 top-1/2 -translate-y-1/2 p-2 rounded-full bg-black/30 text-white/80 z-10">
              <ChevronRight size={22} />
            </button>

            {activeItem.type === 'image' ? (
              <div className="flex flex-col items-center gap-3 max-h-full">
                <img src={activeItem.mediaUrl} alt="status" className="max-h-[68vh] max-w-full rounded-2xl object-contain" />
                {activeItem.text && (
                  <p className="text-sm text-white text-center bg-black/50 px-4 py-2 rounded-xl max-w-md">{activeItem.text}</p>
                )}
              </div>
            ) : (
              <p className="text-2xl sm:text-3xl font-extrabold text-white text-center max-w-lg leading-snug">
                {activeItem.text}
              </p>
            )}
          </div>

          {/* Story Reactions + Reply bar (Feature #14!) */}
          {!activeGroup.isMine && (
            <div className="px-4 pt-2 flex items-center justify-center gap-2">
              {['❤️', '😂', '🔥', '😮', '👏'].map((em) => (
                <button
                  key={em}
                  onClick={async () => {
                    try {
                      await api.post(`/statuses/${activeItem._id}/react`, { emoji: em });
                      navigator.vibrate?.(10);
                      toast.success(`Reacted ${em}`);
                    } catch {}
                  }}
                  className="w-10 h-10 rounded-full bg-black/45 hover:bg-white/25 text-lg active:scale-90 transition-transform"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {/* Bottom song pill + view count + reaction summary */}
          <div className="px-4 pt-3 flex items-center justify-between gap-3">
            {activeItem.songTitle ? (
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/45 backdrop-blur-sm text-xs font-medium text-white max-w-[72%]">
                <Music size={14} className="text-cyan-300 animate-pulse flex-shrink-0" />
                <span className="truncate">{activeItem.songTitle}</span>
              </div>
            ) : <div />}
            <div className="flex items-center gap-2">
              {activeItem.reactions && activeItem.reactions.length > 0 && (
                <span className="px-2.5 py-1 rounded-full bg-black/45 text-xs">
                  {activeItem.reactions.slice(0, 3).map((r) => r.emoji).join('')} {activeItem.reactions.length}
                </span>
              )}
              {activeGroup.isMine && (
                <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 text-xs text-white/85">
                  <Eye size={13} /> {activeItem.viewsCount}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
