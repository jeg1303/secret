import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Paperclip, Send, Reply, Edit2, Trash2, X, Users, LogOut, UserPlus,
  ChevronDown, Image as ImageIcon, FileText, Download, BarChart3, Info, Pin, Star, Mic,
  CalendarCheck, Gamepad2, PenTool, Smile,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import api, { groupsApi, friendsApi, getErrorMessage } from '../../lib/api';
import { prepareFileForUpload, type PreparedUpload } from '../../lib/fileUpload';
import { getPusher } from '../../lib/pusher';
import Avatar from '../layout/Avatar';
import NiroOrb from '../layout/NiroOrb';
import Modal from '../layout/Modal';
import { ShimmerRows } from '../layout/ShimmerRows';
import VoiceNoteRecorder from '../chat/VoiceNoteRecorder';
import VoiceNotePlayer from '../chat/VoiceNotePlayer';
import SharedMediaDrawer from '../chat/SharedMediaDrawer';
import DoodlePadModal from '../chat/DoodlePadModal';
import ChatGamesModal from '../chat/ChatGamesModal';
import GroupPlannerModal from './GroupPlannerModal';
import GroupPollsPanel from './GroupPollsPanel';
import { fileSize, formatMessageTime } from '../../lib/utils';
import type { Message, Group, User } from '../../types';
import Spinner from '../layout/Spinner';

const isAudioFile = (name?: string) => /voice-note|\.(webm|mp3|m4a|ogg|wav)$/i.test(name || '');

export default function GroupChatWindow() {
  const { user, activeGroupId, groups, setActiveGroup, setMobilePanel, openUserProfile } = useAppStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showMembers, setShowMembers] = useState(false);
  const [showPolls, setShowPolls] = useState(false);
  const [showPlanner, setShowPlanner] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const [showDoodle, setShowDoodle] = useState(false);
  const [showMedia, setShowMedia] = useState(false);
  const [pinnedMessage, setPinnedMessage] = useState<{ _id: string; content: string; type: string; fileName?: string } | null>(null);
  const [attachment, setAttachment] = useState<PreparedUpload | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; name?: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; t: number }>({ id: '', t: 0 });
  const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉'];
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef        = useRef<HTMLDivElement>(null);
  const inputRef       = useRef<HTMLTextAreaElement>(null);
  const fileRef        = useRef<HTMLInputElement>(null);
  const imageRef       = useRef<HTMLInputElement>(null);
  const shouldScrollRef = useRef(true);

  const group = groups.find((g) => g._id === activeGroupId);

  useEffect(() => {
    if (!activeGroupId) return;
    setLoading(true);
    setMessages([]);
    setPage(1);
    shouldScrollRef.current = true;
    groupsApi
      .getMessages(activeGroupId, 1)
      .then((r) => {
        setMessages(r.data.messages.reverse());
        setHasMore(r.data.hasMore);
      })
      .catch(console.error)
      .finally(() => setLoading(false));

    api.get(`/chats/${activeGroupId}/meta?type=group`)
      .then((r) => setPinnedMessage(r.data.pinnedMessage || null))
      .catch(() => {});
  }, [activeGroupId]);

  // Only scroll to bottom when flagged
  useEffect(() => {
    if (shouldScrollRef.current && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
      shouldScrollRef.current = false;
    }
  }, [messages]);

  useEffect(() => {
    if (!activeGroupId || !user) return;
    const pusher = getPusher();
    const channel = pusher.subscribe(`private-group-${activeGroupId}`);

    channel.bind('new-message', (msg: Message & { _senderId?: string }) => {
      if (msg._senderId === user._id) return;
      setMessages((prev) => {
        if (prev.some((m) => m._id === msg._id)) return prev;
        const el = listRef.current;
        const nearBottom = !el || (el.scrollHeight - el.scrollTop - el.clientHeight < 120);
        if (nearBottom) shouldScrollRef.current = true;
        return [...prev, msg];
      });
    });
    channel.bind('message-updated', (msg: Message) => {
      setMessages((prev) =>
        prev.map((m) => (m._id === msg._id ? { ...m, ...msg, replyTo: msg.replyTo ?? m.replyTo } : m))
      );
    });
    channel.bind('typing', ({ userId, name }: { userId: string; name: string }) => {
      if (userId === user._id) return;
      setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
      setTimeout(() => setTypingUsers((prev) => prev.filter((n) => n !== name)), 3000);
    });
    channel.bind('pinned-updated', () => {
      api.get(`/chats/${activeGroupId}/meta?type=group`)
        .then((r) => setPinnedMessage(r.data.pinnedMessage || null))
        .catch(() => {});
    });
    channel.bind('poll-updated', () => {
      toast('Group poll updated', { icon: '📊', duration: 2500 });
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(`private-group-${activeGroupId}`);
    };
  }, [activeGroupId, user]);

  async function handleSend() {
    if (!activeGroupId) return;
    const content = text.trim();
    if (!content && !attachment) return;
    setSending(true);
    try {
      const payload = attachment
        ? {
            file: attachment.file,
            fileName: attachment.fileName,
            fileType: attachment.fileType,
            content,
            replyTo: replyTo?._id,
          }
        : { content, replyTo: replyTo?._id };
      const r = await groupsApi.sendMessage(activeGroupId, payload);
      shouldScrollRef.current = true;
      setMessages((prev) => {
        if (prev.some((m) => m._id === r.data._id)) return prev;
        return [...prev, r.data];
      });
      setText('');
      setAttachment(null);
      setReplyTo(null);
      if (inputRef.current) inputRef.current.style.height = 'auto';
    } catch (err) {
      toast.error(getErrorMessage(err, attachment ? 'Upload failed' : 'Failed to send'));
    } finally {
      setSending(false);
    }
  }

  async function pickFile(file?: File | null) {
    if (!file) return;
    try {
      const prepared = await prepareFileForUpload(file);
      setAttachment(prepared);
      inputRef.current?.focus();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not load file'));
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    await pickFile(e.target.files?.[0]);
    e.target.value = '';
  }

  async function sendVoiceNote(upload: PreparedUpload) {
    if (!activeGroupId) return;
    setSending(true);
    try {
      const r = await groupsApi.sendMessage(activeGroupId, {
        file: upload.file,
        fileName: upload.fileName,
        fileType: upload.fileType,
        content: '',
        replyTo: replyTo?._id,
      });
      shouldScrollRef.current = true;
      setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
      setReplyTo(null);
      toast.success('Voice note sent!');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Voice note failed'));
    } finally {
      setSending(false);
    }
  }

  async function handlePin(msg: Message | null) {
    if (!activeGroupId) return;
    try {
      await api.post(`/chats/${activeGroupId}/pin`, { messageId: msg ? msg._id : null, convType: 'group' });
      setPinnedMessage(msg ? { _id: msg._id, content: msg.content, type: msg.type, fileName: msg.fileName } : null);
      toast.success(msg ? 'Message pinned!' : 'Unpinned');
    } catch {
      toast.error('Could not update pin');
    }
  }

  async function handleReact(msgId: string, emoji: string) {
    if (!activeGroupId || !user) return;
    setReactionPickerFor(null);
    setMessages((prev) =>
      prev.map((m) => {
        if (m._id !== msgId) return m;
        const curr = Array.isArray(m.reactions) ? [...m.reactions] : [];
        const i = curr.findIndex((r) => r.emoji === emoji && r.userId === user._id);
        if (i >= 0) curr.splice(i, 1);
        else curr.push({ emoji, userId: user._id });
        return { ...m, reactions: curr };
      })
    );
    try {
      const r = await groupsApi.reactMessage(activeGroupId, msgId, emoji);
      setMessages((prev) =>
        prev.map((m) => (m._id === msgId ? { ...m, ...r.data, replyTo: r.data.replyTo ?? m.replyTo } : m))
      );
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save reaction'));
    }
  }

  function handleBubbleDoubleTap(msg: Message) {
    const now = Date.now();
    if (lastTapRef.current.id === msg._id && now - lastTapRef.current.t < 290) {
      navigator.vibrate?.(12);
      handleReact(msg._id, '❤️');
      lastTapRef.current = { id: '', t: 0 };
    } else {
      lastTapRef.current = { id: msg._id, t: now };
    }
  }

  async function handleStar(msgId: string) {
    try {
      const r = await api.post(`/messages/${msgId}/star`);
      toast.success(r.data.starred ? 'Message starred!' : 'Removed from starred');
    } catch {
      toast.error('Could not star');
    }
  }

  async function handleEdit() {
    if (!editingMsg || !activeGroupId) return;
    try {
      const r = await groupsApi.editMessage(activeGroupId, editingMsg._id, text);
      setMessages((prev) => prev.map((m) => (m._id === r.data._id ? r.data : m)));
      setEditingMsg(null);
      setText('');
    } catch {
      toast.error('Edit failed');
    }
  }

  async function handleDelete(msgId: string) {
    if (!activeGroupId) return;
    try {
      await groupsApi.deleteMessage(activeGroupId, msgId);
      setMessages((prev) => prev.map((m) => (m._id === msgId ? { ...m, deleted: true, content: '' } : m)));
    } catch {
      toast.error('Delete failed');
    }
  }

  async function handleLeave() {
    if (!activeGroupId || !confirm('Leave this group?')) return;
    try {
      await groupsApi.leave(activeGroupId);
      toast.success('Left group');
      setActiveGroup(null);
    } catch {
      toast.error('Failed');
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      editingMsg ? handleEdit() : handleSend();
    }
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
    if (el.scrollTop < 100 && hasMore) {
      const next = page + 1;
      groupsApi.getMessages(activeGroupId!, next).then((r) => {
        setMessages((prev) => [...r.data.messages.reverse(), ...prev]);
        setHasMore(r.data.hasMore);
        setPage(next);
      });
    }
  }

  if (!activeGroupId || !group) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center glass-chat px-6 py-8 min-h-0">
        <NiroOrb size={132} className="mb-5" />
        <p className="text-xl font-bold text-gradient tracking-tight">NIRO Groups</p>
        <p className="text-sm text-white/55 mt-1">Select a group to chat, vote in polls & share media</p>
      </div>
    );
  }

  const isAdmin = group.members.some((m) => m.user._id === user?._id && m.role === 'admin');

  return (
    <div
      className="flex-1 flex flex-col min-h-0 glass-chat relative"
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) pickFile(file);
      }}
    >
      {dragging && (
        <div className="absolute inset-0 z-40 bg-brand-600/20 border-2 border-dashed border-brand-400 backdrop-blur-sm flex items-center justify-center pointer-events-none">
          <div className="card px-6 py-4 text-center">
            <ImageIcon size={28} className="text-brand-400 mx-auto mb-2" />
            <p className="text-sm font-semibold text-white">Drop photo or file to send</p>
          </div>
        </div>
      )}

      {/* Header */}
      <div
        className="flex items-center gap-3 px-3 sm:px-4 py-2.5 glass-bar border-b border-glass flex-shrink-0"
        style={{ paddingTop: 'max(0.65rem, env(safe-area-inset-top))' }}
      >
        <button className="md:hidden glass-pill-btn w-9 h-9 rounded-full flex items-center justify-center text-white/80 flex-shrink-0"
          onClick={() => { setActiveGroup(null); setMobilePanel('list'); }}>
          <ArrowLeft size={17} />
        </button>
        <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'rgba(99,102,241,0.2)', border: '1px solid rgba(99,102,241,0.3)' }}>
          {group.avatar ? <img src={group.avatar} className="w-9 h-9 rounded-xl object-cover" alt={group.name} /> : <span className="text-brand-400 font-bold text-base">#</span>}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-white/90 truncate">{group.name}</div>
          <div className="text-xs text-surface-400 truncate">
            {typingUsers.length > 0 ? `${typingUsers[0]} is typing…` : `${group.members.length} members`}
          </div>
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => setShowPlanner(true)} title="Tasks, Events & Split Bills"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-emerald-400">
            <CalendarCheck size={15} />
          </button>
          <button onClick={() => setShowGames(true)} title="Mini-Games"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-pink-400">
            <Gamepad2 size={15} />
          </button>
          <button onClick={() => setShowPolls(true)} title="Group polls"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-brand-400">
            <BarChart3 size={15} />
          </button>
          <button onClick={() => setShowMedia(true)} title="Shared media"
            className="hidden sm:flex glass-pill-btn w-9 h-9 rounded-full items-center justify-center text-white/75">
            <Info size={16} />
          </button>
          <button onClick={() => setShowMembers(true)} title="Members"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-white/75">
            <Users size={15} />
          </button>
        </div>
      </div>

      {/* Pinned bar */}
      {pinnedMessage && (
        <div className="px-4 py-2 bg-brand-500/10 border-b border-brand-500/20 flex items-center gap-2.5 flex-shrink-0">
          <Pin size={13} className="text-brand-400 flex-shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold text-brand-400 uppercase tracking-wide">Pinned Message</p>
            <p className="text-xs text-white/80 truncate">
              {pinnedMessage.content || (pinnedMessage.type === 'image' ? '📷 Photo' : `📎 ${pinnedMessage.fileName || 'File'}`)}
            </p>
          </div>
          <button onClick={() => handlePin(null)} className="text-white/40 hover:text-white p-1" title="Unpin">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Messages */}
      <div ref={listRef} className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2" onScroll={handleScroll}>
        {hasMore && (
          <div className="flex justify-center py-2">
            <button onClick={() => handleScroll({ currentTarget: { scrollTop: 0 } } as React.UIEvent<HTMLDivElement>)}
              className="text-xs text-brand-500 hover:underline">Load earlier</button>
          </div>
        )}
        {loading && <ShimmerRows count={5} />}

        {messages.map((msg, i) => {
          const isOwn = msg.sender === user?._id;
          const senderMember = group.members.find((m) => m.user._id === msg.sender);
          const senderName = senderMember?.user.name ?? 'Unknown';
          const showDate = i === 0 || new Date(messages[i - 1].createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

          return (
            <React.Fragment key={msg._id}>
              {showDate && (
                <div className="flex items-center gap-3 my-3">
                  <div className="flex-1 h-px bg-surface-200 dark:bg-surface-700" />
                  <span className="text-xs text-surface-400 font-medium px-2">
                    {new Date(msg.createdAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </span>
                  <div className="flex-1 h-px bg-surface-200 dark:bg-surface-700" />
                </div>
              )}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={`flex ${isOwn ? 'justify-end' : 'justify-start'} gap-2 group`}
              >
                {!isOwn && (
                  <button
                    type="button"
                    onClick={() => openUserProfile({ userId: msg.sender })}
                    className="mt-1 flex-shrink-0"
                    title={`View ${senderName}'s profile`}
                  >
                    <Avatar name={senderName} avatar={senderMember?.user.avatar} id={msg.sender} size="xs" />
                  </button>
                )}
                <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[78%] sm:max-w-[70%]`}>
                  {!isOwn && (
                    <button
                      type="button"
                      onClick={() => openUserProfile({ userId: msg.sender })}
                      className="text-xs font-semibold text-brand-600 dark:text-brand-400 mb-0.5 px-1 hover:underline"
                    >
                      {senderName}
                    </button>
                  )}
                  <div
                    onClick={() => handleBubbleDoubleTap(msg)}
                    className={
                      msg.type === 'file' && isAudioFile(msg.fileName) && !msg.deleted
                        ? ''
                        : `${isOwn ? 'message-bubble-out' : 'message-bubble-in'} ${msg.type === 'image' && !msg.deleted ? 'p-1.5' : ''}`
                    }
                  >
                    {msg.deleted ? (
                      <span className="italic opacity-60 text-xs">Message deleted</span>
                    ) : msg.type === 'image' ? (
                      <div className="space-y-1.5">
                        <img
                          src={msg.fileUrl}
                          alt={msg.fileName || 'photo'}
                          onClick={() => setLightboxUrl({ url: msg.fileUrl || '', name: msg.fileName })}
                          className="rounded-xl max-w-[260px] max-h-[320px] w-full object-cover cursor-zoom-in"
                          loading="lazy"
                        />
                        {msg.content && (
                          <p className="text-sm px-2 pb-1 whitespace-pre-wrap break-words">{msg.content}</p>
                        )}
                      </div>
                    ) : msg.type === 'file' && isAudioFile(msg.fileName) ? (
                      <VoiceNotePlayer src={msg.fileUrl} />
                    ) : msg.type === 'file' ? (
                      <a
                        href={msg.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="flex items-center gap-3 min-w-[200px] p-2 rounded-xl bg-black/25 hover:bg-black/40 transition-colors"
                      >
                        <div className="w-9 h-9 rounded-lg bg-white/15 flex items-center justify-center flex-shrink-0">
                          <FileText size={18} className="text-white" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{msg.fileName || 'Attachment'}</p>
                          <p className="text-[10px] text-white/60">Tap to open / download</p>
                        </div>
                        <Download size={15} className="text-white/75 flex-shrink-0" />
                      </a>
                    ) : (
                      <span className="whitespace-pre-wrap break-words">{msg.content}</span>
                    )}
                    {msg.edited && !msg.deleted && <span className="text-[10px] opacity-60 ml-1">(edited)</span>}
                  </div>
                  {Array.isArray(msg.reactions) && msg.reactions.length > 0 && (
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {Object.entries(
                        msg.reactions.reduce<Record<string, number>>((acc, r) => {
                          acc[r.emoji] = (acc[r.emoji] ?? 0) + 1;
                          return acc;
                        }, {})
                      ).map(([emoji, count]) => (
                        <button
                          key={emoji}
                          onClick={() => handleReact(msg._id, emoji)}
                          className="text-xs rounded-full px-2 py-0.5 bg-white/[0.08] border border-white/10 text-white/90"
                        >
                          {emoji} {count > 1 ? count : ''}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-[10px] text-surface-400">{formatMessageTime(msg.createdAt)}</span>
                  </div>
                  {!msg.deleted && (
                    <div className={`flex items-center gap-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity ${isOwn ? 'flex-row-reverse' : ''}`}>
                      <button onClick={() => { setReplyTo(msg); inputRef.current?.focus(); }}
                        title="Reply"
                        className="p-1 rounded-lg bg-white/[0.06] text-white/55 hover:text-white">
                        <Reply size={12} />
                      </button>
                      <button onClick={() => setReactionPickerFor(reactionPickerFor === msg._id ? null : msg._id)}
                        title="React"
                        className="p-1 rounded-lg bg-white/[0.06] text-white/55 hover:text-white">
                        <Smile size={12} />
                      </button>
                      <button onClick={() => handleStar(msg._id)}
                        title="Star"
                        className="p-1 rounded-lg bg-white/[0.06] text-white/55 hover:text-amber-300">
                        <Star size={12} />
                      </button>
                      <button onClick={() => handlePin(msg)}
                        title="Pin"
                        className="p-1 rounded-lg bg-white/[0.06] text-white/55 hover:text-brand-300">
                        <Pin size={12} />
                      </button>
                      {isOwn && (
                        <>
                          <button onClick={() => { setEditingMsg(msg); setText(msg.content); inputRef.current?.focus(); }}
                            className="p-1 rounded-lg bg-surface-100 dark:bg-surface-700 text-surface-500 hover:text-surface-700 dark:hover:text-surface-300">
                            <Edit2 size={12} />
                          </button>
                          <button onClick={() => handleDelete(msg._id)}
                            className="p-1 rounded-lg bg-surface-100 dark:bg-surface-700 text-red-400 hover:text-red-600">
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  )}
                  {reactionPickerFor === msg._id && (
                    <div className="flex gap-1.5 mt-1 p-2 card">
                      {EMOJIS.map((em) => (
                        <button key={em} onClick={() => handleReact(msg._id, em)} className="text-lg hover:scale-125 transition-transform">
                          {em}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </motion.div>
            </React.Fragment>
          );
        })}

        {typingUsers.length > 0 && (
          <div className="flex justify-start gap-2">
            <div className="message-bubble-in">
              <span className="typing-dot" /><span className="typing-dot" /><span className="typing-dot" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Scroll btn */}
      <AnimatePresence>
        {showScrollBtn && (
          <motion.button
            className="absolute bottom-20 right-6 p-2 bg-brand-500 text-white rounded-full shadow-glow"
            onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
            initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
          >
            <ChevronDown size={18} />
          </motion.button>
        )}
      </AnimatePresence>

      {/* Reply/edit preview */}
      <AnimatePresence>
        {(replyTo || editingMsg) && (
          <motion.div className="px-4 py-2 glass-bar border-t border-glass flex items-start gap-3"
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}>
            <div className="flex-1">
              <div className="text-xs font-medium text-brand-500 mb-0.5">
                {editingMsg ? 'Editing message' : 'Replying'}
              </div>
              <div className="text-xs text-surface-500 truncate">{editingMsg ? editingMsg.content : replyTo?.content}</div>
            </div>
            <button onClick={() => { setReplyTo(null); setEditingMsg(null); setText(''); }}
              className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-300">
              <X size={16} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Attachment preview bar */}
      {attachment && (
        <div className="px-3 sm:px-4 py-2.5 glass-bar border-t border-glass flex items-center gap-3 flex-shrink-0">
          {attachment.isImage ? (
            <img src={attachment.file} alt="preview" className="w-12 h-12 rounded-xl object-cover border border-white/15" />
          ) : (
            <div className="w-11 h-11 rounded-xl bg-brand-500/20 border border-brand-400/30 flex items-center justify-center flex-shrink-0">
              <FileText size={20} className="text-brand-300" />
            </div>
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-white truncate">{attachment.fileName}</p>
            <p className="text-[11px] text-white/45">{fileSize(attachment.sizeBytes)} • Ready to send</p>
          </div>
          <button
            onClick={() => setAttachment(null)}
            className="p-2 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-white/75"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Floating Liquid Glass Pill Composer */}
      <div
        className="px-3 sm:px-4 pt-2 flex items-end gap-2 flex-shrink-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.csv,application/*,text/*" onChange={handleFileUpload} />
        <input ref={imageRef} type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />

        <div className="glass-composer flex-1 flex items-end gap-1 rounded-[28px] px-2 py-1.5 min-w-0">
          <button onClick={() => fileRef.current?.click()} title="Upload file"
            className="p-2 rounded-full text-white/60 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0">
            <Paperclip size={17} />
          </button>
          <button onClick={() => imageRef.current?.click()} title="Upload photo"
            className="p-2 rounded-full text-white/60 hover:text-brand-400 hover:bg-white/10 transition-colors flex-shrink-0">
            <ImageIcon size={17} />
          </button>
          <button onClick={() => setShowDoodle(true)} title="Doodle Pad"
            className="hidden sm:flex p-2 rounded-full text-white/60 hover:text-pink-400 hover:bg-white/10 transition-colors flex-shrink-0">
            <PenTool size={16} />
          </button>
          <textarea
            ref={inputRef}
            className="flex-1 resize-none bg-transparent border-0 focus:outline-none text-white placeholder:text-white/40 text-[16px] md:text-sm max-h-28 py-2 px-1.5 min-w-0"
            placeholder={attachment ? 'Add a caption…' : 'Message group…'}
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={(e) => {
              const file = e.clipboardData?.files?.[0];
              if (file) { e.preventDefault(); pickFile(file); }
            }}
            style={{ minHeight: '36px' }}
            onInput={(e) => {
              const t = e.currentTarget;
              t.style.height = 'auto';
              t.style.height = Math.min(t.scrollHeight, 112) + 'px';
            }}
          />
          {!text.trim() && !attachment && !editingMsg ? (
            <VoiceNoteRecorder onSend={sendVoiceNote} disabled={sending} />
          ) : null}
        </div>

        <button onClick={editingMsg ? handleEdit : handleSend} disabled={sending || (!text.trim() && !attachment)}
          aria-label="Send message"
          className="niro-send-orb w-12 h-12 rounded-full disabled:opacity-45 flex items-center justify-center flex-shrink-0">
          {sending ? <Spinner size={18} className="text-white" /> : <Send size={18} />}
        </button>
      </div>

      {/* Image lightbox */}
      {lightboxUrl && (
        <div className="fixed inset-0 z-[300] bg-black/95 flex items-center justify-center p-4" onClick={() => setLightboxUrl(null)}>
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <a href={lightboxUrl.url} download={lightboxUrl.name || 'image'} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()} className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white">
              <Download size={18} />
            </a>
            <button onClick={() => setLightboxUrl(null)} className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white">
              <X size={18} />
            </button>
          </div>
          <img src={lightboxUrl.url} alt={lightboxUrl.name || 'preview'} className="max-w-full max-h-[85vh] rounded-2xl object-contain" onClick={(e) => e.stopPropagation()} />
        </div>
      )}

      {/* Group Polls modal */}
      {showPolls && activeGroupId && (
        <GroupPollsPanel groupId={activeGroupId} onClose={() => setShowPolls(false)} />
      )}

      {/* Group Planner (Tasks, RSVP Events & Split Bills) */}
      {activeGroupId && (
        <GroupPlannerModal open={showPlanner} onClose={() => setShowPlanner(false)} groupId={activeGroupId} memberCount={group.members.length} />
      )}

      {/* In-chat Mini-Games */}
      {activeGroupId && (
        <ChatGamesModal open={showGames} onClose={() => setShowGames(false)} chatId={activeGroupId} convType="group" />
      )}

      {/* Doodle Pad */}
      <DoodlePadModal
        open={showDoodle}
        onClose={() => setShowDoodle(false)}
        onSend={async (upload) => {
          if (!activeGroupId) return;
          setSending(true);
          try {
            const r = await groupsApi.sendMessage(activeGroupId, { file: upload.file, fileName: upload.fileName, fileType: upload.fileType });
            shouldScrollRef.current = true;
            setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
          } catch { toast.error('Doodle failed'); }
          finally { setSending(false); }
        }}
      />

      {/* Shared Media drawer */}
      {showMedia && activeGroupId && (
        <SharedMediaDrawer chatId={activeGroupId} convType="group" onClose={() => setShowMedia(false)} />
      )}

      {/* Members modal */}
      <GroupMembersModal
        group={group}
        open={showMembers}
        onClose={() => setShowMembers(false)}
        isAdmin={isAdmin}
        onLeave={handleLeave}
        onRefresh={async () => {
          const r = await groupsApi.getAll();
          useAppStore.getState().setGroups(r.data);
        }}
      />
    </div>
  );
}

function GroupMembersModal({ group, open, onClose, isAdmin, onLeave, onRefresh }: {
  group: Group; open: boolean; onClose: () => void; isAdmin: boolean; onLeave: () => void; onRefresh: () => void;
}) {
  const { user, openUserProfile } = useAppStore();
  const [friends, setFriends] = useState<User[]>([]);

  useEffect(() => {
    if (open) friendsApi.getFriends().then((r) => setFriends(r.data)).catch(() => {});
  }, [open]);

  const memberIds = group.members.map((m) => m.user._id);
  const addable = friends.filter((f) => !memberIds.includes(f._id));

  async function addMember(uid: string) {
    try {
      await groupsApi.addMember(group._id, uid);
      toast.success('Member added');
      onRefresh();
    } catch { toast.error('Failed'); }
  }

  async function removeMember(uid: string) {
    if (!confirm('Remove this member?')) return;
    try {
      await groupsApi.removeMember(group._id, uid);
      toast.success('Member removed');
      onRefresh();
    } catch { toast.error('Failed'); }
  }

  return (
    <Modal open={open} onClose={onClose} title={`${group.name} – Members`}>
      <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-1">
        {group.members.map((m) => (
          <div key={m.user._id} className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => { onClose(); openUserProfile({ userId: m.user._id }); }}
              className="flex items-center gap-3 flex-1 min-w-0 text-left hover:opacity-90"
            >
              <Avatar name={m.user.name} avatar={m.user.avatar} id={m.user._id} size="sm" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium text-surface-800 dark:text-surface-200 truncate">{m.user.name}</div>
                <div className="text-xs text-surface-400 capitalize">{m.role} • @{m.user.userId}</div>
              </div>
            </button>
            {isAdmin && m.user._id !== user?._id && (
              <button onClick={() => removeMember(m.user._id)}
                className="p-1.5 text-red-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors">
                <X size={14} />
              </button>
            )}
          </div>
        ))}

        {isAdmin && addable.length > 0 && (
          <div className="border-t border-surface-200 dark:border-surface-700 pt-4">
            <p className="text-xs font-semibold text-surface-500 uppercase tracking-wide mb-3">Add Friends</p>
            {addable.map((f) => (
              <div key={f._id} className="flex items-center gap-3 mb-2">
                <Avatar name={f.name} avatar={f.avatar} id={f._id} size="xs" />
                <span className="flex-1 text-sm text-surface-700 dark:text-surface-300">{f.name}</span>
                <button onClick={() => addMember(f._id)}
                  className="p-1.5 bg-brand-500/10 text-brand-600 dark:text-brand-400 hover:bg-brand-500/20 rounded-lg transition-colors">
                  <UserPlus size={14} />
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="border-t border-surface-200 dark:border-surface-700 pt-3">
          <button onClick={onLeave}
            className="flex items-center gap-2 text-sm text-red-500 hover:text-red-600 font-medium">
            <LogOut size={15} /> Leave Group
          </button>
        </div>
      </div>
    </Modal>
  );
}
