import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft, Search, Phone, Video, Paperclip, FileText, Download,
  Send, Smile, Reply, Edit2, Trash2, X, ChevronDown, Image as ImageIcon,
  PhoneIncoming, PhoneOutgoing, PhoneMissed, Pin, Star, Forward, Info,
  BellOff, Clock, Plus, Flame, CalendarClock, Globe, MapPin, Gamepad2,
  Palette, PenTool, Lock, Sparkles, Tv,
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import api, { conversationsApi, groupsApi, callsApi, getErrorMessage } from '../../lib/api';
import { getPusher } from '../../lib/pusher';
import { CHAT_ACCENTS, CHAT_WALLPAPERS } from '../../lib/themes';
import Avatar from '../layout/Avatar';
import NiroOrb from '../layout/NiroOrb';
import GlassSheet from '../layout/GlassSheet';
import { ShimmerRows } from '../layout/ShimmerRows';
import VoiceNoteRecorder from './VoiceNoteRecorder';
import VoiceNotePlayer from './VoiceNotePlayer';
import SharedMediaDrawer from './SharedMediaDrawer';
import DoodlePadModal from './DoodlePadModal';
import StickerGifDrawer from './StickerGifDrawer';
import ChatGamesModal from './ChatGamesModal';
import LinkPreviewCard, { extractFirstUrl } from './LinkPreviewCard';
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
const QUICK_EMOJIS = ['😀', '😂', '😍', '🥳', '🔥', '❤️', '👍', '👏', '🙏', '😎', '😢', '😮', '💯', '🎉', '✨', '🤝'];
const isAudioFile = (name?: string) => /voice-note|\.(webm|mp3|m4a|ogg|wav)$/i.test(name || '');

export default function ChatWindow() {
  const {
    user, activeConvId, conversations, groups, updateConversation, setMobilePanel,
    setActiveConv, setActiveSection, setPendingCall, openUserProfile, mutedIds,
    lockedChatIds, toggleLockChat, chatThemes, setChatTheme, chatDensity, fontScale, theme,
  } = useAppStore();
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
  const [showMedia, setShowMedia] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [pinnedMessage, setPinnedMessage] = useState<{ _id: string; content: string; type: string; fileName?: string } | null>(null);
  const [disappearHours, setDisappearHours] = useState(0);
  const [forwardMsg, setForwardMsg] = useState<Message | null>(null);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());
  const [showTools, setShowTools] = useState(false);
  const [showDoodle, setShowDoodle] = useState(false);
  const [showStickers, setShowStickers] = useState(false);
  const [showGames, setShowGames] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [scheduleAt, setScheduleAt] = useState('');
  const [showChatTheme, setShowChatTheme] = useState(false);
  const [viewOnce, setViewOnce] = useState(false);
  const [unseenWhileScrolled, setUnseenWhileScrolled] = useState(0);
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const swipeStartRef = useRef<number | null>(null);
  const lastTapRef = useRef<{ id: string; t: number }>({ id: '', t: 0 });
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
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

    api.get(`/chats/${activeConvId}/meta?type=conv`)
      .then((r) => {
        setPinnedMessage(r.data.pinnedMessage || null);
        setDisappearHours(Number(r.data.disappearHours || 0));
      })
      .catch(() => {});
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
        else setUnseenWhileScrolled((n) => n + 1);
        return [...prev, msg];
      });
      conversationsApi.markSeen(activeConvId).catch(() => {});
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
      api.get(`/chats/${activeConvId}/meta?type=conv`)
        .then((r) => setPinnedMessage(r.data.pinnedMessage || null))
        .catch(() => {});
    });

    channel.bind('disappear-updated', ({ hours }: { hours: number }) => {
      setDisappearHours(Number(hours || 0));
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
    const dist = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBtn(dist > 200);
    if (dist < 100 && unseenWhileScrolled > 0) setUnseenWhileScrolled(0);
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
            isViewOnce: viewOnce,
          }
        : { content, replyTo: replyTo?._id };
      const r = await conversationsApi.sendMessage(activeConvId, payload);
      shouldScrollRef.current = true;
      navigator.vibrate?.(8);
      setMessages((prev) => {
        if (prev.some((m) => m._id === r.data._id)) return prev;
        return [...prev, r.data];
      });
      updateConversation({ ...conv!, lastMessage: r.data });
      setText('');
      setAttachment(null);
      setViewOnce(false);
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

  async function sendVoiceNote(upload: PreparedUpload) {
    if (!activeConvId) return;
    setSending(true);
    try {
      const r = await conversationsApi.sendMessage(activeConvId, {
        file: upload.file,
        fileName: upload.fileName,
        fileType: upload.fileType,
        content: '',
        replyTo: replyTo?._id,
      });
      shouldScrollRef.current = true;
      setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
      if (conv) updateConversation({ ...conv, lastMessage: r.data });
      setReplyTo(null);
      toast.success('Voice note sent!');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Voice note failed'));
    } finally {
      setSending(false);
    }
  }

  async function handlePin(msg: Message | null) {
    if (!activeConvId) return;
    try {
      await api.post(`/chats/${activeConvId}/pin`, { messageId: msg ? msg._id : null, convType: 'conversation' });
      setPinnedMessage(msg ? { _id: msg._id, content: msg.content, type: msg.type, fileName: msg.fileName } : null);
      toast.success(msg ? 'Message pinned!' : 'Unpinned');
    } catch {
      toast.error('Could not update pin');
    }
    setContextMenu(null);
  }

  async function handleStar(msgId: string) {
    try {
      const r = await api.post(`/messages/${msgId}/star`);
      setStarredIds((prev) => {
        const next = new Set(prev);
        if (r.data.starred) next.add(msgId);
        else next.delete(msgId);
        return next;
      });
      toast.success(r.data.starred ? 'Message starred!' : 'Removed from starred');
    } catch {
      toast.error('Could not star message');
    }
    setContextMenu(null);
  }

  async function forwardTo(targetType: 'dm' | 'group', targetId: string, label: string) {
    if (!forwardMsg) return;
    try {
      const payload = forwardMsg.type === 'text'
        ? { content: forwardMsg.content }
        : { content: forwardMsg.content || `[Forwarded ${forwardMsg.type}] ${forwardMsg.fileName || ''}\n${forwardMsg.fileUrl || ''}` };
      if (targetType === 'dm') await conversationsApi.sendMessage(targetId, payload);
      else await groupsApi.sendMessage(targetId, payload);
      toast.success(`Forwarded to ${label}`);
      setForwardMsg(null);
    } catch {
      toast.error('Forward failed');
    }
  }

  async function handleTranslate(msg: Message) {
    if (!msg.content) return;
    try {
      const r = await api.post('/translate', { text: msg.content, to: 'en' });
      setTranslations((prev) => ({ ...prev, [msg._id]: r.data.translated }));
    } catch {
      toast.error('Translation failed');
    }
    setContextMenu(null);
  }

  async function openViewOnce(msg: Message) {
    try {
      const r = await api.post(`/messages/${msg._id}/view-once`);
      setLightboxUrl({ url: r.data.fileUrl, name: r.data.fileName || 'View once' });
      toast('Opened once — media will vanish', { icon: '🔥' });
      if (msg.sender !== user?._id) {
        setMessages((prev) => prev.map((m) => (m._id === msg._id ? { ...m, fileUrl: '', content: '🔥 View-once media opened' } : m)));
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Already opened or expired'));
    }
  }

  async function handleScheduleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeConvId || !text.trim() || !scheduleAt) return;
    try {
      await api.post('/scheduled', {
        convId: activeConvId,
        convType: 'conversation',
        content: text.trim(),
        sendAt: new Date(scheduleAt).toISOString(),
      });
      toast.success(`Scheduled for ${new Date(scheduleAt).toLocaleString()}`);
      setText('');
      setScheduleAt('');
      setShowSchedule(false);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Schedule failed'));
    }
  }

  function shareLocation() {
    setShowTools(false);
    if (!navigator.geolocation) {
      toast.error('Geolocation is not supported on this device');
      return;
    }
    toast.loading('Getting your location…', { id: 'loc' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        toast.dismiss('loc');
        const { latitude, longitude } = pos.coords;
        const mapsUrl = `https://maps.google.com/?q=${latitude.toFixed(5)},${longitude.toFixed(5)}`;
        if (!activeConvId) return;
        const r = await conversationsApi.sendMessage(activeConvId, {
          content: `📍 My Location: ${mapsUrl}`,
        });
        shouldScrollRef.current = true;
        setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
        toast.success('Location pin shared!');
      },
      () => {
        toast.dismiss('loc');
        toast.error('Allow location permission to share a pin');
      }
    );
  }

  function shareWatchTogether() {
    setShowTools(false);
    const url = window.prompt('Paste a YouTube or video URL to watch together:');
    if (!url || !activeConvId) return;
    conversationsApi.sendMessage(activeConvId, { content: `🎬 Watch Together: ${url.trim()}` })
      .then((r) => {
        shouldScrollRef.current = true;
        setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
      })
      .catch(() => toast.error('Could not share link'));
  }

  async function sendDirectText(val: string) {
    if (!activeConvId || !val.trim()) return;
    const r = await conversationsApi.sendMessage(activeConvId, { content: val.trim() });
    shouldScrollRef.current = true;
    setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
    if (conv) updateConversation({ ...conv, lastMessage: r.data });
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

  async function handleReact(msgId: string, emoji: string) {
    if (!activeConvId || !user) return;
    setReactionPickerFor(null);
    // Optimistic instant toggle so reactions feel silky on iPhone!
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
      const r = await conversationsApi.reactMessage(activeConvId, msgId, emoji);
      setMessages((prev) =>
        prev.map((m) => (m._id === msgId ? { ...m, ...r.data, replyTo: r.data.replyTo ?? m.replyTo } : m))
      );
    } catch (err) {
      toast.error(getErrorMessage(err, 'Could not save reaction'));
    }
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
    const firstName = user?.name?.split(' ')[0] || 'there';
    return (
      <div className="flex-1 flex flex-col items-center justify-center glass-chat px-6 py-8 min-h-0 overflow-y-auto">
        <div className="w-full max-w-md flex flex-col items-center text-center">
          <h2 className="text-3xl font-bold tracking-tight text-white">Hi {firstName},</h2>
          <p className="text-sm text-white/55 mt-1.5 mb-6 max-w-xs">
            Choose a conversation or jump straight into a private moment.
          </p>

          <NiroOrb size={146} className="mb-8" />

          <div className="grid grid-cols-2 gap-3 w-full">
            <button
              onClick={() => { setActiveSection('friends'); setMobilePanel('list'); }}
              className="glass-tile rounded-[24px] p-4 text-left flex flex-col gap-3"
            >
              <div className="w-9 h-9 rounded-full glass-pill-btn flex items-center justify-center text-brand-400">
                <Phone size={16} />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Friends</div>
                <div className="text-[11px] text-white/50">Call & connect</div>
              </div>
            </button>
            <button
              onClick={() => { setActiveSection('calls'); setMobilePanel('list'); }}
              className="glass-tile rounded-[24px] p-4 text-left flex flex-col gap-3"
            >
              <div className="w-9 h-9 rounded-full glass-pill-btn flex items-center justify-center text-emerald-400">
                <Video size={16} />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Calls</div>
                <div className="text-[11px] text-white/50">Voice & video log</div>
              </div>
            </button>
            <button
              onClick={() => { setActiveSection('status'); setMobilePanel('list'); }}
              className="glass-tile rounded-[24px] p-4 text-left flex flex-col gap-3"
            >
              <div className="w-9 h-9 rounded-full glass-pill-btn flex items-center justify-center text-pink-400">
                <ImageIcon size={16} />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Status</div>
                <div className="text-[11px] text-white/50">Stories with songs</div>
              </div>
            </button>
            <button
              onClick={() => { setActiveSection('add-friend'); setMobilePanel('list'); }}
              className="glass-tile rounded-[24px] p-4 text-left flex flex-col gap-3"
            >
              <div className="w-9 h-9 rounded-full glass-pill-btn flex items-center justify-center text-cyan-400">
                <Search size={16} />
              </div>
              <div>
                <div className="text-sm font-semibold text-white">Find People</div>
                <div className="text-[11px] text-white/50">Search @username</div>
              </div>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const perChat = activeConvId ? chatThemes[activeConvId] : undefined;
  const perChatWp = perChat?.wallpaper ? CHAT_WALLPAPERS.find((w) => w.id === perChat.wallpaper) : undefined;
  const perChatAccent = perChat?.accent ? CHAT_ACCENTS.find((a) => a.id === perChat.accent) : undefined;
  const customBgStyle: React.CSSProperties | undefined = perChatWp
    ? { background: theme === 'dark' ? perChatWp.cssDark : perChatWp.cssLight, backgroundSize: perChatWp.id === 'grid' ? '22px 22px' : 'cover' }
    : undefined;
  const isLockedChat = activeConvId ? lockedChatIds.includes(activeConvId) : false;

  return (
    <div
      className="flex-1 flex flex-col min-h-0 glass-chat relative"
      style={customBgStyle}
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
          className="md:hidden glass-pill-btn w-9 h-9 rounded-full flex items-center justify-center text-white/80 flex-shrink-0"
          onClick={() => { setActiveConv(null); setMobilePanel('list'); }}
        >
          <ArrowLeft size={17} />
        </button>
        {otherUser && (
          <button
            type="button"
            onClick={() => openUserProfile({ userId: otherUser._id })}
            className="flex items-center gap-3 flex-1 min-w-0 text-left hover:opacity-90 transition-opacity"
            title="View profile"
          >
            <Avatar name={otherUser.name} avatar={otherUser.avatar} id={otherUser._id} size="sm" online={otherUser.isOnline} />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-white truncate flex items-center gap-1.5">
                <span className="truncate">{otherUser.name}</span>
                {mutedIds.includes(activeConvId) && <BellOff size={12} className="text-white/40 flex-shrink-0" />}
                {disappearHours > 0 && <Clock size={12} className="text-amber-400 flex-shrink-0" />}
              </div>
              <div className="text-[11px] text-white/45 truncate">
                {typingUsers.length > 0 ? (
                  <span className="text-brand-400 font-medium">typing…</span>
                ) : otherUser.isOnline ? (
                  <span className="text-emerald-400">Online • tap for profile</span>
                ) : (
                  `@${otherUser.userId} • tap for profile`
                )}
              </div>
            </div>
          </button>
        )}
        <div className="flex items-center gap-1 flex-shrink-0">
          <button onClick={() => startCall('voice')}
            title="Voice call"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-emerald-400">
            <Phone size={15} />
          </button>
          <button onClick={() => startCall('video')}
            title="Video call"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-brand-400">
            <Video size={15} />
          </button>
          <button onClick={() => setShowGames(true)}
            title="Mini-Games"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-pink-400">
            <Gamepad2 size={15} />
          </button>
          <button onClick={() => { setShowSearch((v) => !v); setSearchQ(''); setSearchResults([]); }}
            title="Search chat"
            className="hidden sm:flex glass-pill-btn w-9 h-9 rounded-full items-center justify-center text-white/75">
            <Search size={15} />
          </button>
          <button onClick={() => setShowMedia(true)}
            title="Shared media & info"
            className="glass-pill-btn w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center text-white/75">
            <Info size={15} />
          </button>
        </div>
      </div>

      {/* Pinned message bar */}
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
        className={`flex-1 min-h-0 overflow-y-auto px-3.5 sm:px-4 py-4 ${chatDensity === 'compact' ? 'space-y-1' : 'space-y-2'}`}
        style={{ fontSize: `${fontScale}rem` }}
        onScroll={handleScroll}
      >
        {hasMore && (
          <div className="flex justify-center py-2">
            <button onClick={loadMore} className="text-xs text-brand-500 hover:underline">Load earlier messages</button>
          </div>
        )}
        {loading && <ShimmerRows count={6} />}

        {messages.map((msg, i) => {
          const isOwn = msg.sender === user?._id;
          const prev = i > 0 ? messages[i - 1] : null;
          const showDate = !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
          const grouped = Boolean(prev && !showDate && prev.sender === msg.sender && !parseCallMessage(prev.content));
          const callInfo = parseCallMessage(msg.content);

          return (
            <React.Fragment key={msg._id}>
              {showDate && (
                <div className="sticky top-1 z-10 flex justify-center my-3 pointer-events-none">
                  <span className="text-[10px] text-white/65 font-semibold px-3 py-1 rounded-full glass-pill">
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
                      className={`${
                        msg.type === 'file' && isAudioFile(msg.fileName) && !msg.deleted
                          ? ''
                          : `${isOwn ? 'message-bubble-out' : 'message-bubble-in'} ${msg.type === 'image' && !msg.deleted && !msg.isViewOnce ? 'p-1.5' : ''}`
                      } relative`}
                      style={
                        isOwn && perChatAccent && !(msg.type === 'file' && isAudioFile(msg.fileName))
                          ? { background: `linear-gradient(135deg, ${perChatAccent.from}, ${perChatAccent.to})` }
                          : undefined
                      }
                      onContextMenu={(e) => openContextMenu(e, msg)}
                      onClick={() => handleBubbleDoubleTap(msg)}
                      onTouchStart={(e) => {
                        swipeStartRef.current = e.touches[0].clientX;
                        if (longPressRef.current) clearTimeout(longPressRef.current);
                        if (!msg.deleted) {
                          longPressRef.current = setTimeout(() => {
                            navigator.vibrate?.(15);
                            setContextMenu({ msg, x: 0, y: 0 });
                          }, 480);
                        }
                      }}
                      onTouchMove={() => {
                        if (longPressRef.current) {
                          clearTimeout(longPressRef.current);
                          longPressRef.current = null;
                        }
                      }}
                      onTouchEnd={(e) => {
                        if (longPressRef.current) {
                          clearTimeout(longPressRef.current);
                          longPressRef.current = null;
                        }
                        if (swipeStartRef.current === null) return;
                        const dx = e.changedTouches[0].clientX - swipeStartRef.current;
                        swipeStartRef.current = null;
                        if (Math.abs(dx) > 58 && !msg.deleted) {
                          navigator.vibrate?.(10);
                          setReplyTo(msg);
                          inputRef.current?.focus();
                        }
                      }}
                    >
                      {msg.deleted ? (
                        <span className="italic opacity-60 text-xs">🚫 Message deleted</span>
                      ) : msg.isViewOnce ? (
                        msg.fileUrl ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openViewOnce(msg); }}
                            className="flex items-center gap-2 text-xs font-semibold py-0.5"
                          >
                            <Flame size={15} className="text-amber-300" />
                            Tap to view once
                          </button>
                        ) : (
                          <span className="italic opacity-70 text-xs flex items-center gap-1.5">
                            <Flame size={13} /> Opened once
                          </span>
                        )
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
                        <>
                          <span className="whitespace-pre-wrap break-words">{msg.content}</span>
                          {extractFirstUrl(msg.content) && <LinkPreviewCard url={extractFirstUrl(msg.content)!} />}
                          {translations[msg._id] && (
                            <div className="mt-1.5 pt-1.5 border-t border-white/20 text-xs italic opacity-90 flex items-start gap-1">
                              <Globe size={11} className="mt-0.5 flex-shrink-0" />
                              <span>{translations[msg._id]}</span>
                            </div>
                          )}
                        </>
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
                          title="React"
                          className="p-1.5 rounded-lg text-white/50 hover:text-white bg-white/[0.06] hover:bg-white/[0.12]">
                          <Smile size={12} />
                        </button>
                        <button onClick={() => handleStar(msg._id)}
                          title="Star"
                          className={`p-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] ${starredIds.has(msg._id) ? 'text-amber-400' : 'text-white/50 hover:text-amber-300'}`}>
                          <Star size={12} />
                        </button>
                        <button onClick={() => handlePin(msg)}
                          title="Pin"
                          className="p-1.5 rounded-lg text-white/50 hover:text-brand-300 bg-white/[0.06] hover:bg-white/[0.12]">
                          <Pin size={12} />
                        </button>
                        <button onClick={() => setForwardMsg(msg)}
                          title="Forward"
                          className="p-1.5 rounded-lg text-white/50 hover:text-white bg-white/[0.06] hover:bg-white/[0.12]">
                          <Forward size={12} />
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

      {/* Scroll to bottom / smart unread badge */}
      <AnimatePresence>
        {showScrollBtn && (
          <motion.button
            className="absolute bottom-24 right-5 px-3 py-2 niro-send-orb rounded-full flex items-center gap-1.5 text-xs font-bold shadow-lg"
            onClick={() => {
              messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
              setUnseenWhileScrolled(0);
            }}
            initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}
          >
            <ChevronDown size={15} />
            {unseenWhileScrolled > 0 ? `${unseenWhileScrolled} new` : ''}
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
            <p className="text-[11px] text-white/45">{fileSize(attachment.sizeBytes)} • {viewOnce ? 'View-once ON' : 'Ready to send'}</p>
          </div>
          <button
            type="button"
            onClick={() => setViewOnce((v) => !v)}
            title="Toggle View-Once"
            className={`px-2.5 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1 ${
              viewOnce ? 'bg-amber-500 text-black' : 'bg-white/[0.08] text-white/70'
            }`}
          >
            <Flame size={13} /> 1×
          </button>
          <button
            onClick={() => { setAttachment(null); setViewOnce(false); }}
            className="p-2 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-white/75"
          >
            <X size={15} />
          </button>
        </div>
      )}

      {/* Quick Emoji Picker popover */}
      <AnimatePresence>
        {showEmojiPicker && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="mx-3 mb-2 p-2.5 card flex flex-wrap gap-1.5 justify-center flex-shrink-0"
          >
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  setText((t) => t + em);
                  setShowEmojiPicker(false);
                  inputRef.current?.focus();
                }}
                className="text-xl hover:scale-125 transition-transform p-1"
              >
                {em}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Liquid Glass Pill Composer (matching Screen 3 mockup!) */}
      <div
        className="px-3 sm:px-4 pt-2 flex items-end gap-2 flex-shrink-0"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <input ref={fileRef} type="file" className="hidden" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.csv,application/*,text/*" onChange={handleFileUpload} />
        <input ref={imageRef} type="file" className="hidden" accept="image/*" onChange={handleFileUpload} />

        <div className="glass-composer flex-1 flex items-end gap-1 rounded-[28px] px-2 py-1.5 min-w-0">
          <button
            type="button"
            onClick={() => setShowTools(true)}
            title="More tools (Doodle, Stickers, Location, Schedule, Theme)"
            className="p-2 rounded-full text-white/70 hover:text-brand-400 hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <Plus size={18} />
          </button>
          <button
            onClick={() => imageRef.current?.click()}
            title="Upload photo"
            className="hidden sm:flex p-2 rounded-full text-white/60 hover:text-brand-400 hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <ImageIcon size={17} />
          </button>
          <button
            type="button"
            onClick={() => setShowEmojiPicker((v) => !v)}
            title="Emojis"
            className="hidden sm:flex p-2 rounded-full text-white/60 hover:text-amber-400 hover:bg-white/10 transition-colors flex-shrink-0"
          >
            <Smile size={17} />
          </button>
          <textarea
            ref={inputRef}
            className="flex-1 resize-none bg-transparent border-0 focus:outline-none text-white placeholder:text-white/40 text-[16px] md:text-sm max-h-28 py-2 px-1.5 min-w-0"
            placeholder={attachment ? 'Add a caption…' : 'Type your message…'}
            rows={1}
            value={text}
            onChange={(e) => { setText(e.target.value); handleTyping(); }}
            onKeyDown={onKeyDown}
            onPaste={handlePaste}
            style={{ height: 'auto', minHeight: '36px' }}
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

        <button
          onClick={editingMsg ? handleEdit : handleSend}
          disabled={sending || (!text.trim() && !attachment)}
          aria-label="Send message"
          className="niro-send-orb w-12 h-12 rounded-full disabled:opacity-45 disabled:cursor-not-allowed flex items-center justify-center flex-shrink-0"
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

      {/* iOS Bottom Sheet Action Menu (with quick emoji reaction bar!) */}
      <GlassSheet open={Boolean(contextMenu)} onClose={() => setContextMenu(null)} title="Message Actions">
        {contextMenu && (
          <div className="p-3 space-y-3">
            {/* Emoji Reactions Row */}
            <div className="flex items-center justify-between gap-1 px-2 py-2 rounded-2xl bg-white/[0.06] border border-white/10">
              {EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    navigator.vibrate?.(10);
                    handleReact(contextMenu.msg._id, em);
                    setContextMenu(null);
                  }}
                  className="text-2xl hover:scale-125 active:scale-90 transition-transform flex-1 text-center"
                >
                  {em}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
            <button onClick={() => { setReplyTo(contextMenu.msg); setContextMenu(null); inputRef.current?.focus(); }}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Reply size={15} className="text-brand-400" /> Reply
            </button>
            <button onClick={() => handleReact(contextMenu.msg._id, '❤️').then(() => setContextMenu(null))}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Sparkles size={15} className="text-pink-400" /> Love ❤️
            </button>
            <button onClick={() => handlePin(contextMenu.msg)}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Pin size={15} className="text-cyan-400" /> Pin
            </button>
            <button onClick={() => handleStar(contextMenu.msg._id)}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Star size={15} className="text-amber-400" /> Star
            </button>
            <button onClick={() => handleTranslate(contextMenu.msg)}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Globe size={15} className="text-emerald-400" /> Translate
            </button>
            <button onClick={() => { setForwardMsg(contextMenu.msg); setContextMenu(null); }}
              className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
              <Forward size={15} className="text-white/80" /> Forward
            </button>
            {contextMenu.msg.sender === user?._id && (
              <>
                <button onClick={() => { setEditingMsg(contextMenu.msg); setText(contextMenu.msg.content); setContextMenu(null); inputRef.current?.focus(); }}
                  className="glass-tile rounded-2xl p-3 text-xs font-semibold text-white flex items-center gap-2">
                  <Edit2 size={15} /> Edit
                </button>
                <button onClick={() => handleDelete(contextMenu.msg._id)}
                  className="glass-tile rounded-2xl p-3 text-xs font-semibold text-red-400 flex items-center gap-2">
                  <Trash2 size={15} /> Delete
                </button>
              </>
            )}
            </div>
          </div>
        )}
      </GlassSheet>

      {/* Rich Chat Tools Drawer (+) */}
      <GlassSheet open={showTools} onClose={() => setShowTools(false)} title="Chat Tools">
        <div className="p-4 grid grid-cols-3 gap-2.5">
          <button onClick={() => { setShowTools(false); imageRef.current?.click(); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <ImageIcon size={20} className="text-cyan-400" /> Photo
          </button>
          <button onClick={() => { setShowTools(false); fileRef.current?.click(); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <Paperclip size={20} className="text-brand-400" /> File
          </button>
          <button onClick={() => { setShowTools(false); setShowDoodle(true); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <PenTool size={20} className="text-pink-400" /> Doodle
          </button>
          <button onClick={() => { setShowTools(false); setShowStickers(true); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <Smile size={20} className="text-amber-400" /> Stickers
          </button>
          <button onClick={shareLocation} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <MapPin size={20} className="text-emerald-400" /> Location
          </button>
          <button onClick={shareWatchTogether} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <Tv size={20} className="text-violet-400" /> Watch
          </button>
          <button onClick={() => { setShowTools(false); setShowSchedule(true); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <CalendarClock size={20} className="text-sky-400" /> Schedule
          </button>
          <button onClick={() => { setShowTools(false); setShowChatTheme(true); }} className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white">
            <Palette size={20} className="text-rose-400" /> Theme
          </button>
          <button
            onClick={() => {
              if (activeConvId) {
                toggleLockChat(activeConvId);
                toast.success(isLockedChat ? 'Removed from Vault' : 'Hidden in Vault 🔒');
              }
              setShowTools(false);
            }}
            className="glass-tile rounded-2xl p-3 flex flex-col items-center gap-1.5 text-[11px] font-semibold text-white"
          >
            <Lock size={20} className={isLockedChat ? 'text-emerald-400' : 'text-amber-300'} /> {isLockedChat ? 'Unhide' : 'Lock Chat'}
          </button>
        </div>
      </GlassSheet>

      {/* Schedule Message Sheet */}
      <GlassSheet open={showSchedule} onClose={() => setShowSchedule(false)} title="Schedule Message">
        <form onSubmit={handleScheduleSubmit} className="p-4 space-y-3">
          <textarea className="input text-xs resize-none" rows={3} placeholder="Message to send later…" value={text} onChange={(e) => setText(e.target.value)} required />
          <input type="datetime-local" className="input text-xs" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} required />
          <button type="submit" className="btn-primary w-full text-xs py-2.5">Schedule Send</button>
        </form>
      </GlassSheet>

      {/* Per-Friend Custom Theme Sheet */}
      <GlassSheet open={showChatTheme} onClose={() => setShowChatTheme(false)} title="Theme for This Chat">
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {CHAT_ACCENTS.map((a) => (
              <button
                key={a.id}
                onClick={() => activeConvId && setChatTheme(activeConvId, { accent: a.id })}
                className={`p-2 rounded-2xl border text-[10px] font-semibold text-white ${perChat?.accent === a.id ? 'border-white' : 'border-white/10'}`}
              >
                <span className="block h-5 rounded-lg mb-1" style={{ background: `linear-gradient(135deg, ${a.from}, ${a.to})` }} />
                {a.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-3 gap-2">
            {CHAT_WALLPAPERS.map((w) => (
              <button
                key={w.id}
                onClick={() => activeConvId && setChatTheme(activeConvId, { wallpaper: w.id })}
                className={`p-1.5 rounded-2xl border text-[10px] font-semibold text-white ${perChat?.wallpaper === w.id ? 'border-white' : 'border-white/10'}`}
              >
                <span className="block h-8 rounded-lg mb-1 border border-white/10" style={{ background: theme === 'dark' ? w.cssDark : w.cssLight }} />
                {w.label}
              </button>
            ))}
          </div>
        </div>
      </GlassSheet>

      {/* Doodle Pad */}
      <DoodlePadModal
        open={showDoodle}
        onClose={() => setShowDoodle(false)}
        onSend={async (upload) => {
          if (!activeConvId) return;
          setSending(true);
          try {
            const r = await conversationsApi.sendMessage(activeConvId, { file: upload.file, fileName: upload.fileName, fileType: upload.fileType });
            shouldScrollRef.current = true;
            setMessages((prev) => (prev.some((m) => m._id === r.data._id) ? prev : [...prev, r.data]));
          } catch { toast.error('Doodle failed'); }
          finally { setSending(false); }
        }}
      />

      {/* Stickers & GIFs */}
      <StickerGifDrawer
        open={showStickers}
        onClose={() => setShowStickers(false)}
        onSelectSticker={(em) => sendDirectText(em)}
        onSelectGif={(url) => sendDirectText(url)}
      />

      {/* Mini-Games */}
      {activeConvId && (
        <ChatGamesModal open={showGames} onClose={() => setShowGames(false)} chatId={activeConvId} convType="conversation" />
      )}
      {/* Shared Media & Disappearing Messages drawer */}
      {showMedia && activeConvId && (
        <SharedMediaDrawer
          chatId={activeConvId}
          convType="conversation"
          disappearHours={disappearHours}
          onDisappearChange={setDisappearHours}
          onClose={() => setShowMedia(false)}
        />
      )}

      {/* Forward Message Modal */}
      {forwardMsg && (
        <div className="fixed inset-0 z-[270] bg-black/80 flex items-center justify-center p-4" onClick={() => setForwardMsg(null)}>
          <div className="card w-full max-w-sm max-h-[80vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 py-3 border-b border-glass">
              <h3 className="text-sm font-bold text-white flex items-center gap-2"><Forward size={15} className="text-brand-400" /> Forward message</h3>
              <button onClick={() => setForwardMsg(null)} className="text-white/50 hover:text-white"><X size={16} /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {conversations.filter((c) => c._id !== activeConvId).map((c) => {
                const p = c.participants.find((u) => u._id !== user?._id);
                if (!p) return null;
                return (
                  <button key={c._id} onClick={() => forwardTo('dm', c._id, p.name)} className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] text-left">
                    <Avatar name={p.name} avatar={p.avatar} id={p._id} size="xs" />
                    <span className="text-xs font-semibold text-white truncate">{p.name}</span>
                  </button>
                );
              })}
              {groups.map((g) => (
                <button key={g._id} onClick={() => forwardTo('group', g._id, g.name)} className="w-full flex items-center gap-2.5 p-2 rounded-xl hover:bg-white/[0.08] text-left">
                  <div className="w-7 h-7 rounded-lg bg-brand-500/20 text-brand-400 flex items-center justify-center text-xs font-bold">#</div>
                  <span className="text-xs font-semibold text-white truncate">{g.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
