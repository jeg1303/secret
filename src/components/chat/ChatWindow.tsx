import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft, Search, Phone, Video, Paperclip, FileText, Download,
  Send, Smile, Reply, Edit2, Trash2, X, ChevronDown, Image as ImageIcon,
  PhoneIncoming, PhoneOutgoing, PhoneMissed,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { conversationsApi, callsApi, getErrorMessage } from '../../lib/api';
import { getPusher } from '../../lib/pusher';
import Avatar from '../layout/Avatar';
import { fileSize, formatMessageTime } from '../../lib/utils';
import {
  formatCallDuration,
  parseCallMessage,
  prepareFileForUpload,
  type PreparedUpload,
} from '../../lib/fileUpload';
import type { Message, Conversation, User } from '../../types';
import Spinner from '../layout/Spinner';

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉'];

export default function ChatWindow() {
  const { user, activeConvId, conversations, updateConversation, setMobilePanel, setActiveConv, setPendingCall } = useAppStore();
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState('');
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editingMsg, setEditingMsg] = useState<Message | null>(null);
  const [showSearch, setShowSearch] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [showScrollBtn, setShowScrollBtn] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ msg: Message; x: number; y: number } | null>(null);
  const [reactionPickerFor, setReactionPickerFor] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [attachment, setAttachment] = useState<PreparedUpload | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; name?: string } | null>(null);
  const [dragging, setDragging] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const typingTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldScrollRef = useRef(true);   // true = scroll to bottom on next render
  const loadingMoreRef  = useRef(false);  // prevents concurrent loadMore calls

  const conv = conversations.find((c) => c._id === activeConvId);
  const otherUser: User | undefined = conv?.participants.find((p) => p._id !== user?._id);

  // Load messages — always scroll to bottom on initial load
  useEffect(() => {
    if (!activeConvId) return;
    setLoading(true);
    setMessages([]);
    setPage(1);
    shouldScrollRef.current = true;
    conversationsApi
      .getMessages(activeConvId, 1)
      .then((r) => {
        setMessages(r.data.messages.reverse());
        setHasMore(r.data.hasMore);
        conversationsApi.markSeen(activeConvId).catch(() => {});
      })
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [activeConvId]);

  // Scroll to bottom ONLY when shouldScrollRef is true
  useEffect(() => {
    if (shouldScrollRef.current && messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
      shouldScrollRef.current = false;
    }
  }, [messages]);

  // Pusher subscription
  useEffect(() => {
    if (!activeConvId || !user) return;
    const pusher = getPusher();
    const channel = pusher.subscribe(`private-conv-${activeConvId}`);

    channel.bind('new-message', (msg: Message & { _senderId?: string }) => {
      // Skip if this is our own message — we already added it optimistically in handleSend
      if (msg._senderId === user._id) return;
      setMessages((prev) => {
        if (prev.some((m) => m._id === msg._id)) return prev;
        const el = listRef.current;
        const nearBottom = !el || (el.scrollHeight - el.scrollTop - el.clientHeight < 120);
        if (nearBottom) shouldScrollRef.current = true;
        return [...prev, msg];
      });
      conversationsApi.markSeen(activeConvId).catch(() => {});
    });

    channel.bind('message-updated', (msg: Message) => {
      setMessages((prev) => prev.map((m) => (m._id === msg._id ? msg : m)));
    });

    channel.bind('typing', ({ userId, name }: { userId: string; name: string }) => {
      if (userId === user._id) return;
      setTypingUsers((prev) => (prev.includes(name) ? prev : [...prev, name]));
      setTimeout(() => setTypingUsers((prev) => prev.filter((n) => n !== name)), 3000);
    });

    return () => {
      channel.unbind_all();
      pusher.unsubscribe(`private-conv-${activeConvId}`);
    };
  }, [activeConvId, user]);

  async function loadMore() {
    if (!activeConvId || !hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;

    // Remember scroll position before prepending older messages
    const el = listRef.current;
    const prevScrollHeight = el?.scrollHeight ?? 0;

    try {
      const nextPage = page + 1;
      const r = await conversationsApi.getMessages(activeConvId, nextPage);
      setMessages((prev) => [...r.data.messages.reverse(), ...prev]);
      setHasMore(r.data.hasMore);
      setPage(nextPage);

      // Restore scroll position so the view doesn't jump to the top
      requestAnimationFrame(() => {
        if (el) {
          el.scrollTop = el.scrollHeight - prevScrollHeight;
        }
      });
    } finally {
      loadingMoreRef.current = false;
    }
  }

  function handleScroll(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 200);
    if (el.scrollTop < 80 && hasMore && !loadingMoreRef.current) loadMore();
  }

  function handleTyping() {
    if (!activeConvId) return;
    if (typingTimeout.current) clearTimeout(typingTimeout.current);
    // fire-and-forget
    fetch(`/api/conversations/${activeConvId}/typing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('nnp_token')}`,
      },
    }).catch(() => {});
    typingTimeout.current = setTimeout(() => {}, 2000);
  }

  async function handleSend() {
    if (!activeConvId) return;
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
      const r = await conversationsApi.sendMessage(activeConvId, payload);
      shouldScrollRef.current = true;
      setMessages((prev) => {
        if (prev.some((m) => m._id === r.data._id)) return prev;
        return [...prev, r.data];
      });
      updateConversation({ ...conv!, lastMessage: r.data });
      setText('');
      setAttachment(null);
      setReplyTo(null);
      if (inputRef.current) inputRef.current.style.height = 'auto';
    } catch (err) {
      toast.error(getErrorMessage(err, attachment ? 'Upload failed' : 'Failed to send message'));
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

  function handlePaste(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    const file = e.clipboardData?.files?.[0];
    if (file) {
      e.preventDefault();
      pickFile(file);
    }
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) pickFile(file);
  }

  async function handleEdit() {
    if (!editingMsg || !activeConvId) return;
    try {
      const r = await conversationsApi.editMessage(activeConvId, editingMsg._id, text);
      setMessages((prev) => prev.map((m) => (m._id === r.data._id ? r.data : m)));
      setEditingMsg(null);
      setText('');
    } catch {
      toast.error('Edit failed');
    }
  }

  async function handleDelete(msgId: string) {
    if (!activeConvId) return;
    try {
      await conversationsApi.deleteMessage(activeConvId, msgId);
      setMessages((prev) =>
        prev.map((m) => (m._id === msgId ? { ...m, deleted: true, content: '' } : m))
      );
    } catch {
      toast.error('Delete failed');
    }
    setContextMenu(null);
  }

  async function handleReact(msgId: string, emoji: string) {
    if (!activeConvId) return;
    try {
      const r = await conversationsApi.reactMessage(activeConvId, msgId, emoji);
      setMessages((prev) => prev.map((m) => (m._id === msgId ? r.data : m)));
    } catch {}
    setReactionPickerFor(null);
  }

  function startCall(type: 'voice' | 'video') {
    if (!otherUser || !activeConvId) return;
    import('../../lib/notifications').then((m) => m.unlockAudio());
    setPendingCall({
      type,
      convId: activeConvId,
      remoteUser: { id: otherUser._id, name: otherUser.name, avatar: otherUser.avatar },
      direction: 'outgoing',
    });
  }

  async function handleSearch() {
    if (!searchQ.trim() || !activeConvId) return;
    const r = await conversationsApi.search(activeConvId, searchQ);
    setSearchResults(r.data);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      editingMsg ? handleEdit() : handleSend();
    }
  }

  function openContextMenu(e: React.MouseEvent, msg: Message) {
    e.preventDefault();
    setContextMenu({ msg, x: e.clientX, y: e.clientY });
  }

  if (!activeConvId || !conv) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center glass-chat text-surface-400 min-h-0">
        <div className="w-16 h-16 rounded-2xl flex items-center justify-center mb-4"
          style={{ background: 'rgba(99,102,241,0.15)', boxShadow: '0 0 24px rgba(99,102,241,0.2)' }}>
          <svg className="w-8 h-8 text-brand-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
          </svg>
        </div>
        <p className="text-sm font-semibold text-white/70">Select a conversation</p>
        <p className="text-xs mt-1 text-white/40">Choose from your chats on the left</p>
      </div>
    );
  }

  return (
    <div
      className="flex-1 flex flex-col min-h-0 glass-chat relative"
      onClick={() => setContextMenu(null)}
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
    >
      {/* Drag & drop overlay */}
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
        <button
          className="md:hidden p-2 rounded-xl hover:bg-white/10 text-white/75"
          onClick={() => { setActiveConv(null); setMobilePanel('list'); }}
        >
          <ArrowLeft size={19} />
        </button>
        {otherUser && (
          <Avatar name={otherUser.name} avatar={otherUser.avatar} id={otherUser._id} size="sm" online={otherUser.isOnline} />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-white truncate">
            {otherUser?.name ?? 'Unknown'}
          </div>
          <div className="text-[11px] text-white/45 truncate">
            {typingUsers.length > 0 ? (
              <span className="text-brand-400 font-medium">typing…</span>
            ) : otherUser?.isOnline ? (
              <span className="text-emerald-400">Online</span>
            ) : (
              otherUser?.userId ? `@${otherUser.userId}` : 'Offline'
            )}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => startCall('voice')}
            title="Voice call"
            className="p-2.5 rounded-xl hover:bg-emerald-500/15 text-white/70 hover:text-emerald-400 transition-colors">
            <Phone size={18} />
          </button>
          <button onClick={() => startCall('video')}
            title="Video call"
            className="p-2.5 rounded-xl hover:bg-brand-500/15 text-white/70 hover:text-brand-400 transition-colors">
            <Video size={18} />
          </button>
          <button onClick={() => { setShowSearch((v) => !v); setSearchQ(''); setSearchResults([]); }}
            title="Search chat"
            className="p-2.5 rounded-xl hover:bg-white/10 text-white/60 hover:text-white transition-colors">
            <Search size={17} />
          </button>
        </div>
      </div>

      {/* Search bar */}
      <AnimatePresence>
        {showSearch && (
          <motion.div
            className="px-4 py-2 glass-bar border-b border-glass flex gap-2"
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          >
            <input
              className="input py-1.5 text-sm flex-1"
              placeholder="Search in conversation…"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
            />
            <button onClick={handleSearch} className="btn-primary py-1.5 px-3 text-sm">Search</button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Search results overlay */}
      {showSearch && searchResults.length > 0 && (
        <div className="absolute top-24 left-0 right-0 z-10 mx-4 card p-3 max-h-64 overflow-y-auto space-y-1">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-surface-500">{searchResults.length} result(s)</span>
            <button onClick={() => setSearchResults([])} className="text-surface-400 hover:text-surface-600"><X size={14} /></button>
          </div>
          {searchResults.map((m) => (
            <div key={m._id} className="text-sm text-surface-700 dark:text-surface-300 p-2 rounded-lg bg-surface-50 dark:bg-surface-800">
              {m.content}
              <span className="text-xs text-surface-400 ml-2">{formatMessageTime(m.createdAt)}</span>
            </div>
          ))}
        </div>
      )}

      {/* Messages */}
      <div
        ref={listRef}
        className="flex-1 min-h-0 overflow-y-auto px-4 py-4 space-y-2"
        onScroll={handleScroll}
      >
        {hasMore && (
          <div className="flex justify-center py-2">
            <button onClick={loadMore} className="text-xs text-brand-500 hover:underline">Load earlier messages</button>
          </div>
        )}
        {loading && <div className="flex justify-center py-8"><Spinner /></div>}

        {messages.map((msg, i) => {
          const isOwn = msg.sender === user?._id;
          const prev = i > 0 ? messages[i - 1] : null;
          const showDate = !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
          const grouped = Boolean(prev && !showDate && prev.sender === msg.sender && !parseCallMessage(prev.content));
          const callInfo = parseCallMessage(msg.content);

          return (
            <React.Fragment key={msg._id}>
              {showDate && (
                <div className="flex justify-center my-4">
                  <span className="text-[11px] text-white/50 font-medium px-3 py-1 rounded-full bg-white/[0.06] border border-white/[0.08]">
                    {formatDatePill(msg.createdAt)}
                  </span>
                </div>
              )}

              {callInfo ? (
                <div className="flex justify-center my-2">
                  <div className="flex items-center gap-3 px-4 py-2.5 rounded-2xl bg-[#0e0e14] border border-white/[0.09] max-w-xs w-full sm:w-auto">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 ${
                      ['missed', 'no-answer', 'declined', 'busy'].includes(callInfo.status)
                        ? 'bg-red-500/15 text-red-400'
                        : 'bg-emerald-500/15 text-emerald-400'
                    }`}>
                      {['missed', 'no-answer', 'declined', 'busy'].includes(callInfo.status) ? (
                        <PhoneMissed size={17} />
                      ) : callInfo.callerId === user?._id ? (
                        <PhoneOutgoing size={17} />
                      ) : (
                        <PhoneIncoming size={17} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-semibold text-white">
                        {callInfo.status === 'completed'
                          ? `${callInfo.callType === 'video' ? 'Video' : 'Voice'} call`
                          : callInfo.status === 'declined'
                          ? `Declined ${callInfo.callType} call`
                          : callInfo.status === 'busy'
                          ? 'User busy'
                          : `Missed ${callInfo.callType} call`}
                      </p>
                      <p className="text-[11px] text-white/45">
                        {callInfo.status === 'completed' ? `${formatCallDuration(callInfo.duration)} • ` : ''}
                        {formatMessageTime(msg.createdAt)}
                      </p>
                    </div>
                    <button
                      onClick={() => startCall(callInfo.callType)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/[0.07] hover:bg-brand-600/30 text-white/80 hover:text-white text-[11px] font-semibold flex-shrink-0 transition-colors"
                    >
                      Call
                    </button>
                  </div>
                </div>
              ) : (
                <div className={`flex ${isOwn ? 'justify-end' : 'justify-start'} ${grouped ? 'mt-0.5' : 'mt-2.5'} group`}>
                  <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[82%] sm:max-w-[70%]`}>
                    {/* Reply preview */}
                    {msg.replyTo && !msg.deleted && (
                      <div className="text-[11px] px-3 py-1.5 rounded-xl mb-1 border-l-2 border-brand-400 bg-white/[0.05] text-white/55 max-w-full truncate">
                        {(msg.replyTo as Message).deleted ? 'Original deleted' : truncateStr((msg.replyTo as Message).content || '📎 Attachment', 60)}
                      </div>
                    )}

                    <div
                      className={`${isOwn ? 'message-bubble-out' : 'message-bubble-in'} ${msg.type === 'image' && !msg.deleted ? 'p-1.5' : ''} relative`}
                      onContextMenu={(e) => openContextMenu(e, msg)}
                    >
                      {msg.deleted ? (
                        <span className="italic opacity-60 text-xs">🚫 Message deleted</span>
                      ) : msg.type === 'image' ? (
                        <div className="space-y-1.5">
                          <img
                            src={msg.fileUrl}
                            alt={msg.fileName || 'photo'}
                            onClick={() => setLightboxUrl({ url: msg.fileUrl || '', name: msg.fileName })}
                            className="rounded-xl max-w-[260px] max-h-[320px] w-full object-cover cursor-zoom-in hover:opacity-95 transition-opacity"
                            loading="lazy"
                          />
                          {msg.content && (
                            <p className="text-sm px-2 pb-1 whitespace-pre-wrap break-words">{msg.content}</p>
                          )}
                        </div>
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
                      {msg.edited && !msg.deleted && (
                        <span className="text-[10px] opacity-60 ml-1.5">(edited)</span>
                      )}
                    </div>

                    {/* Reactions */}
                    {msg.reactions?.length > 0 && (
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {groupReactions(msg.reactions).map(({ emoji, count }) => (
                          <button
                            key={emoji}
                            className="text-xs rounded-full px-2 py-0.5 bg-white/[0.08] border border-white/10 text-white/90 hover:bg-white/[0.14]"
                            onClick={() => handleReact(msg._id, emoji)}
                          >
                            {emoji} {count > 1 ? count : ''}
                          </button>
                        ))}
                      </div>
                    )}

                    <div className={`flex items-center gap-1 mt-0.5 px-1 ${isOwn ? 'flex-row-reverse' : ''}`}>
                      <span className="text-[10px] text-white/30">{formatMessageTime(msg.createdAt)}</span>
                      {isOwn && !msg.deleted && <StatusIcon status={msg.status} />}
                    </div>

                    {/* Action buttons on hover */}
                    {!msg.deleted && (
                      <div className={`flex items-center gap-1 mt-0.5 opacity-0 group-hover:opacity-100 transition-opacity ${isOwn ? 'flex-row-reverse' : ''}`}>
                        <button onClick={() => { setReplyTo(msg); inputRef.current?.focus(); }}
                          className="p-1.5 rounded-lg text-white/50 hover:text-white bg-white/[0.06] hover:bg-white/[0.12]">
                          <Reply size={12} />
                        </button>
                        <button onClick={() => setReactionPickerFor(reactionPickerFor === msg._id ? null : msg._id)}
                          className="p-1.5 rounded-lg text-white/50 hover:text-white bg-white/[0.06] hover:bg-white/[0.12]">
                          <Smile size={12} />
                        </button>
                        {isOwn && msg.type === 'text' && (
                          <button onClick={() => { setEditingMsg(msg); setText(msg.content); inputRef.current?.focus(); }}
                            className="p-1.5 rounded-lg text-white/50 hover:text-white bg-white/[0.06] hover:bg-white/[0.12]">
                            <Edit2 size={12} />
                          </button>
                        )}
                        {isOwn && (
                          <button onClick={() => handleDelete(msg._id)}
                            className="p-1.5 rounded-lg text-red-400/80 hover:text-red-400 bg-red-500/10 hover:bg-red-500/20">
                            <Trash2 size={12} />
                          </button>
                        )}
                      </div>
                    )}

                    {/* Reaction picker */}
                    {reactionPickerFor === msg._id && (
                      <div className="flex gap-1.5 mt-1 p-2 card">
                        {EMOJIS.map((e) => (
                          <button key={e} onClick={() => handleReact(msg._id, e)}
                            className="text-lg hover:scale-125 transition-transform">
                            {e}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </React.Fragment>
          );
        })}

        {/* Typing indicator */}
        {typingUsers.length > 0 && (
          <div className="flex justify-start">
            <div className="message-bubble-in">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Scroll to bottom */}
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

      {/* Reply preview */}
      <AnimatePresence>
        {(replyTo || editingMsg) && (
          <motion.div
            className="px-4 py-2 glass-bar border-t border-glass flex items-start gap-3"
            initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          >
            <div className="flex-1">
              <div className="text-xs font-medium text-brand-400 mb-0.5">
                {editingMsg ? 'Editing message' : `Replying to ${replyTo?.sender === user?._id ? 'yourself' : otherUser?.name}`}
              </div>
              <div className="text-xs text-white/40 truncate">
                {editingMsg ? editingMsg.content : replyTo?.content}
              </div>
            </div>
            <button onClick={() => { setReplyTo(null); setEditingMsg(null); setText(''); }}
              className="text-white/30 hover:text-white/70 transition-colors">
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

      {/* Input bar */}
      <div
        className="px-2.5 sm:px-4 pt-2.5 glass-bar border-t border-glass flex items-end gap-1.5 sm:gap-2 flex-shrink-0"
        style={{ paddingBottom: 'max(0.65rem, env(safe-area-inset-bottom))' }}
      >
        <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.csv,application/*,text/*" onChange={handleFileUpload} />
        <input ref={imageRef} type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />
        <button
          onClick={() => fileRef.current?.click()}
          title="Upload file"
          className="p-2.5 rounded-xl text-white/55 hover:text-white hover:bg-white/10 transition-colors flex-shrink-0"
        >
          <Paperclip size={18} />
        </button>
        <button
          onClick={() => imageRef.current?.click()}
          title="Upload photo"
          className="p-2.5 rounded-xl text-white/55 hover:text-brand-300 hover:bg-white/10 transition-colors flex-shrink-0"
        >
          <ImageIcon size={18} />
        </button>
        <textarea
          ref={inputRef}
          className="flex-1 resize-none input max-h-32 py-2.5"
          placeholder={attachment ? 'Add a caption…' : 'Type a message…'}
          rows={1}
          value={text}
          onChange={(e) => { setText(e.target.value); handleTyping(); }}
          onKeyDown={onKeyDown}
          onPaste={handlePaste}
          style={{ height: 'auto', minHeight: '42px' }}
          onInput={(e) => {
            const t = e.currentTarget;
            t.style.height = 'auto';
            t.style.height = Math.min(t.scrollHeight, 128) + 'px';
          }}
        />
        <button
          onClick={editingMsg ? handleEdit : handleSend}
          disabled={sending || (!text.trim() && !attachment)}
          className="p-2.5 bg-brand-600 hover:bg-brand-500 disabled:opacity-40 disabled:cursor-not-allowed text-white rounded-xl transition-colors flex-shrink-0 min-h-[42px] min-w-[42px] flex items-center justify-center"
        >
          {sending ? <Spinner size={18} className="text-white" /> : <Send size={18} />}
        </button>
      </div>

      {/* Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[300] bg-black/95 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div className="absolute top-4 right-4 flex items-center gap-2">
            <a
              href={lightboxUrl.url}
              download={lightboxUrl.name || 'image'}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white"
            >
              <Download size={18} />
            </a>
            <button
              onClick={() => setLightboxUrl(null)}
              className="p-2.5 rounded-full bg-white/15 hover:bg-white/25 text-white"
            >
              <X size={18} />
            </button>
          </div>
          <img
            src={lightboxUrl.url}
            alt={lightboxUrl.name || 'preview'}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {/* Context menu */}
      <AnimatePresence>
        {contextMenu && (
          <motion.div
            className="fixed z-50 card py-1 min-w-[140px]"
            style={{ top: contextMenu.y, left: contextMenu.x }}
            initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.9, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button onClick={() => { setReplyTo(contextMenu.msg); setContextMenu(null); inputRef.current?.focus(); }}
              className="flex items-center gap-2 w-full px-4 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors">
              <Reply size={14} /> Reply
            </button>
            {contextMenu.msg.sender === user?._id && (
              <>
                <button onClick={() => { setEditingMsg(contextMenu.msg); setText(contextMenu.msg.content); setContextMenu(null); inputRef.current?.focus(); }}
                  className="flex items-center gap-2 w-full px-4 py-2 text-sm text-white/70 hover:bg-white/5 hover:text-white transition-colors">
                  <Edit2 size={14} /> Edit
                </button>
                <button onClick={() => handleDelete(contextMenu.msg._id)}
                  className="flex items-center gap-2 w-full px-4 py-2 text-sm text-red-400 hover:bg-red-500/10 transition-colors">
                  <Trash2 size={14} /> Delete
                </button>
              </>
            )}
          </motion.div>
        )}
      </AnimatePresence>
      {/* Active call */}
      {/* Active call is handled globally in App.tsx */}
    </div>
  );
}

function StatusIcon({ status }: { status: Message['status'] }) {
  if (status === 'seen')
    return <span className="text-brand-500 text-[10px] font-bold">✓✓</span>;
  if (status === 'delivered')
    return <span className="text-surface-400 text-[10px] font-bold">✓✓</span>;
  return <span className="text-surface-300 text-[10px]">✓</span>;
}

function groupReactions(reactions: { emoji: string; userId: string }[]) {
  const map: Record<string, number> = {};
  for (const r of reactions) map[r.emoji] = (map[r.emoji] ?? 0) + 1;
  return Object.entries(map).map(([emoji, count]) => ({ emoji, count }));
}

function formatDatePill(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}

function truncateStr(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
