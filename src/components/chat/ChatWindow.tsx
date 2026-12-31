import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft, Search, MoreVertical, Phone, Video, Paperclip,
  Send, Smile, Reply, Edit2, Trash2, X, ChevronDown, Image as ImageIcon
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import { conversationsApi, callsApi } from '../../lib/api';
import { getPusher } from '../../lib/pusher';
import Avatar from '../layout/Avatar';
import { formatMessageTime } from '../../lib/utils';
import type { Message, Conversation, User } from '../../types';
import Spinner from '../layout/Spinner';
import CallModal, { type CallState } from '../call/CallModal';

const EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🔥', '👏', '🎉'];

export default function ChatWindow() {
  const { user, activeConvId, conversations, updateConversation, setMobilePanel, setActiveConv } = useAppStore();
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
  const [activeCall, setActiveCall] = useState<CallState | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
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
    const content = text.trim();
    if (!content || !activeConvId) return;
    setSending(true);
    try {
      const r = await conversationsApi.sendMessage(activeConvId, {
        content,
        replyTo: replyTo?._id,
      });
      shouldScrollRef.current = true;
      setMessages((prev) => {
        if (prev.some((m) => m._id === r.data._id)) return prev;
        return [...prev, r.data];
      });
      updateConversation({ ...conv!, lastMessage: r.data });
      setText('');
      setReplyTo(null);
    } catch {
      toast.error('Failed to send message');
    } finally {
      setSending(false);
    }
  }

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !activeConvId) return;
    const formData = new FormData();
    formData.append('file', file);
    if (replyTo) formData.append('replyTo', replyTo._id);
    setSending(true);
    try {
      const r = await conversationsApi.sendMessage(activeConvId, formData);
      shouldScrollRef.current = true;
      setMessages((prev) => {
        if (prev.some((m) => m._id === r.data._id)) return prev;
        return [...prev, r.data];
      });
      setReplyTo(null);
    } catch {
      toast.error('File upload failed');
    } finally {
      setSending(false);
      e.target.value = '';
    }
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
    setActiveCall({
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
    <div className="flex-1 flex flex-col min-h-0 glass-chat relative" onClick={() => setContextMenu(null)}>
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 glass-bar border-b border-glass flex-shrink-0">
        <button
          className="md:hidden p-2 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-800 text-surface-500"
          onClick={() => { setActiveConv(null); setMobilePanel('list'); }}
        >
          <ArrowLeft size={18} />
        </button>
        {otherUser && (
          <Avatar name={otherUser.name} avatar={otherUser.avatar} id={otherUser._id} size="sm" online={otherUser.isOnline} />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-semibold text-white/90">
            {otherUser?.name ?? 'Unknown'}
          </div>
          <div className="text-xs text-white/40">
            {typingUsers.length > 0
              ? `${typingUsers[0]} is typing…`
              : otherUser?.isOnline
              ? 'Online'
              : 'Offline'}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => startCall('voice')}
            className="p-2 rounded-xl hover:bg-white/10 text-white/50 hover:text-white/90 transition-colors">
            <Phone size={17} />
          </button>
          <button onClick={() => startCall('video')}
            className="p-2 rounded-xl hover:bg-white/10 text-white/50 hover:text-white/90 transition-colors">
            <Video size={17} />
          </button>
          <button onClick={() => { setShowSearch((v) => !v); setSearchQ(''); setSearchResults([]); }}
            className="p-2 rounded-xl hover:bg-white/10 text-white/50 hover:text-white/90 transition-colors">
            <Search size={17} />
          </button>
          <button className="p-2 rounded-xl hover:bg-white/10 text-white/50 hover:text-white/90 transition-colors">
            <MoreVertical size={17} />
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
          const showDate = i === 0 || new Date(messages[i - 1].createdAt).toDateString() !== new Date(msg.createdAt).toDateString();

          return (
            <React.Fragment key={msg._id}>
              {showDate && (
                <div className="flex items-center gap-3 my-3">
                  <div className="flex-1 h-px" style={{ background: 'rgba(99,102,241,0.15)' }} />
                  <span className="text-xs text-white/35 font-medium px-2">
                    {new Date(msg.createdAt).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                  </span>
                  <div className="flex-1 h-px" style={{ background: 'rgba(99,102,241,0.15)' }} />
                </div>
              )}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.15 }}
                className={`flex ${isOwn ? 'justify-end' : 'justify-start'} group`}
              >
                <div className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'} max-w-[70%]`}>
                  {/* Reply preview */}
                  {msg.replyTo && !msg.deleted && (
                    <div className={`text-xs px-3 py-1.5 rounded-lg mb-1 border-l-2 border-brand-500 ${
                      isOwn
                        ? 'bg-brand-500/20 text-brand-300'
                        : 'text-white/50'
                    }`} style={!isOwn ? { background: 'rgba(99,102,241,0.1)' } : {}}>
                      {(msg.replyTo as Message).deleted ? 'Original deleted' : truncateStr((msg.replyTo as Message).content, 60)}
                    </div>
                  )}

                  <div
                    className={`${isOwn ? 'message-bubble-out' : 'message-bubble-in'} relative`}
                    onContextMenu={(e) => openContextMenu(e, msg)}
                  >
                    {msg.deleted ? (
                      <span className="italic opacity-60 text-xs">Message deleted</span>
                    ) : msg.type === 'image' ? (
                      <img src={msg.fileUrl} alt="image" className="rounded-xl max-w-[240px] max-h-[300px] object-cover" />
                    ) : msg.type === 'file' ? (
                      <a href={msg.fileUrl} target="_blank" rel="noreferrer" className="flex items-center gap-2 underline text-sm">
                        <Paperclip size={14} />
                        {msg.fileName ?? 'Download file'}
                      </a>
                    ) : (
                      <span className="whitespace-pre-wrap break-words">{msg.content}</span>
                    )}
                    {msg.edited && !msg.deleted && (
                      <span className="text-[10px] opacity-60 ml-1">(edited)</span>
                    )}
                  </div>

                  {/* Reactions */}
                  {msg.reactions?.length > 0 && (
                    <div className="flex gap-1 mt-1 flex-wrap">
                      {groupReactions(msg.reactions).map(({ emoji, count }) => (
                        <button
                          key={emoji}
                          className="text-xs rounded-full px-1.5 py-0.5 transition-colors"
                          style={{ background: 'rgba(99,102,241,0.15)', color: 'rgba(165,180,252,0.9)' }}
                          onClick={() => handleReact(msg._id, emoji)}
                        >
                          {emoji} {count > 1 ? count : ''}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className={`flex items-center gap-1 mt-0.5 ${isOwn ? 'flex-row-reverse' : ''}`}>
                    <span className="text-[10px] text-white/30">{formatMessageTime(msg.createdAt)}</span>
                    {isOwn && !msg.deleted && <StatusIcon status={msg.status} />}
                  </div>

                  {/* Action buttons on hover */}
                  {!msg.deleted && (
                    <div className={`flex items-center gap-1 mt-1 opacity-0 group-hover:opacity-100 transition-opacity ${isOwn ? 'flex-row-reverse' : ''}`}>
                      <button onClick={() => { setReplyTo(msg); inputRef.current?.focus(); }}
                        className="p-1 rounded-lg text-white/40 hover:text-white/80 transition-colors"
                        style={{ background: 'rgba(99,102,241,0.12)' }}>
                        <Reply size={12} />
                      </button>
                      <button onClick={() => setReactionPickerFor(reactionPickerFor === msg._id ? null : msg._id)}
                        className="p-1 rounded-lg text-white/40 hover:text-white/80 transition-colors"
                        style={{ background: 'rgba(99,102,241,0.12)' }}>
                        <Smile size={12} />
                      </button>
                      {isOwn && (
                        <>
                          <button onClick={() => { setEditingMsg(msg); setText(msg.content); inputRef.current?.focus(); }}
                            className="p-1 rounded-lg text-white/40 hover:text-white/80 transition-colors"
                            style={{ background: 'rgba(99,102,241,0.12)' }}>
                            <Edit2 size={12} />
                          </button>
                          <button onClick={() => handleDelete(msg._id)}
                            className="p-1 rounded-lg text-red-400/70 hover:text-red-400 transition-colors"
                            style={{ background: 'rgba(239,68,68,0.10)' }}>
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Reaction picker */}
                  <AnimatePresence>
                    {reactionPickerFor === msg._id && (
                      <motion.div
                        className="flex gap-1.5 mt-1 p-2 card"
                        initial={{ scale: 0.8, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        exit={{ scale: 0.8, opacity: 0 }}
                      >
                        {EMOJIS.map((e) => (
                          <button key={e} onClick={() => handleReact(msg._id, e)}
                            className="text-lg hover:scale-125 transition-transform">
                            {e}
                          </button>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </motion.div>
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

      {/* Input bar */}
      <div className="px-4 py-3 glass-bar border-t border-glass flex items-end gap-2 flex-shrink-0">
        <input ref={fileRef} type="file" className="hidden" accept="image/*,application/pdf,.doc,.docx,.txt" onChange={handleFileUpload} />
        <button
          onClick={() => fileRef.current?.click()}
          className="p-2.5 rounded-xl text-white/40 hover:text-white/80 hover:bg-white/5 transition-colors flex-shrink-0"
        >
          <Paperclip size={18} />
        </button>
        <button
          onClick={() => { fileRef.current?.setAttribute('accept', 'image/*'); fileRef.current?.click(); }}
          className="p-2.5 rounded-xl text-white/40 hover:text-white/80 hover:bg-white/5 transition-colors flex-shrink-0"
        >
          <ImageIcon size={18} />
        </button>
        <textarea
          ref={inputRef}
          className="flex-1 resize-none input max-h-32"
          placeholder="Type a message…"
          rows={1}
          value={text}
          onChange={(e) => { setText(e.target.value); handleTyping(); }}
          onKeyDown={onKeyDown}
          style={{ height: 'auto', minHeight: '44px' }}
          onInput={(e) => {
            const t = e.currentTarget;
            t.style.height = 'auto';
            t.style.height = Math.min(t.scrollHeight, 128) + 'px';
          }}
        />
        <button
          onClick={editingMsg ? handleEdit : handleSend}
          disabled={sending || !text.trim()}
          className="p-2.5 bg-brand-500 hover:bg-brand-600 disabled:opacity-50 disabled:cursor-not-allowed text-white rounded-xl transition-all flex-shrink-0 shadow-glow-sm"
        >
          {sending ? <Spinner size={18} className="text-white" /> : <Send size={18} />}
        </button>
      </div>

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
      <AnimatePresence>
        {activeCall && (
          <CallModal call={activeCall} onClose={() => setActiveCall(null)} />
        )}
      </AnimatePresence>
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

function truncateStr(s: string, n: number) {
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}
