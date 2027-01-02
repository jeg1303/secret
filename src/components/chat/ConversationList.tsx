import React, { useEffect, useState } from 'react';
import { Search, MessageSquarePlus, BellOff, Hash, User as UserIcon, Bookmark, Sparkles, Lock, Plus } from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import toast from 'react-hot-toast';
import { useAppStore } from '../../store/useAppStore';
import api, { conversationsApi } from '../../lib/api';
import Avatar from '../layout/Avatar';
import Spinner from '../layout/Spinner';
import { ShimmerRows } from '../layout/ShimmerRows';
import SavedNotesModal from './SavedNotesModal';
import NiroAssistantModal from './NiroAssistantModal';
import { verifyBiometric } from '../../lib/biometrics';
import { formatConvTime } from '../../lib/utils';
import { formatMessagePreview } from '../../lib/fileUpload';
import type { Conversation, StatusGroup } from '../../types';

interface GlobalSearchMsg {
  _id: string;
  conversationId: string;
  convType: 'conversation' | 'group';
  content: string;
  senderName: string;
  createdAt: string;
}

export default function ConversationList() {
  const {
    user, conversations, setConversations, setActiveConv, setActiveGroup,
    setActiveSection, activeConvId, setMobilePanel, mutedIds, lockedChatIds,
    biometricEnabled, biometricCredId, appLockPin,
  } = useAppStore();
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [searchMode, setSearchMode] = useState<'chats' | 'messages'>('chats');
  const [globalResults, setGlobalResults] = useState<GlobalSearchMsg[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);
  const [storyGroups, setStoryGroups] = useState<StatusGroup[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  useEffect(() => {
    setLoading(true);
    conversationsApi
      .getAll()
      .then((r) => setConversations(r.data))
      .catch(console.error)
      .finally(() => setLoading(false));

    api.get('/statuses')
      .then((r) => setStoryGroups(r.data.groups || []))
      .catch(() => {});
  }, []);

  async function toggleVault() {
    if (vaultUnlocked) {
      setVaultUnlocked(false);
      return;
    }
    if (biometricEnabled && biometricCredId) {
      const res = await verifyBiometric(biometricCredId);
      if (res.ok) {
        setVaultUnlocked(true);
        toast.success('Vault unlocked');
      } else {
        toast.error(res.reason || 'Verification cancelled');
      }
      return;
    }
    if (appLockPin) {
      const entered = window.prompt('Enter your 4-digit NIRO PIN to open Vault:');
      if (entered === appLockPin) {
        setVaultUnlocked(true);
        toast.success('Vault unlocked');
      } else if (entered !== null) {
        toast.error('Incorrect PIN');
      }
      return;
    }
    setVaultUnlocked(true);
  }

  useEffect(() => {
    if (searchMode !== 'messages' || !search.trim()) {
      setGlobalResults([]);
      return;
    }
    setSearchingGlobal(true);
    const t = setTimeout(() => {
      api.get(`/search?q=${encodeURIComponent(search.trim())}`)
        .then((r) => setGlobalResults(r.data.messages || []))
        .catch(() => setGlobalResults([]))
        .finally(() => setSearchingGlobal(false));
    }, 300);
    return () => clearTimeout(t);
  }, [search, searchMode]);

  const filtered = conversations.filter((c) => {
    const isLocked = lockedChatIds.includes(c._id);
    if (vaultUnlocked ? !isLocked : isLocked) return false;
    const other = c.participants.find((p) => p._id !== user?._id);
    return other?.name.toLowerCase().includes(search.toLowerCase());
  });

  function getOther(c: Conversation) {
    return c.participants.find((p) => p._id !== user?._id)!;
  }

  function handleSelect(id: string) {
    setActiveConv(id);
    setMobilePanel('chat');
  }

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-4 pt-4 pb-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <img src="/icons/icon-192.png" alt="NIRO" className="md:hidden w-8 h-8 rounded-xl object-cover shadow-glow-sm flex-shrink-0" />
            <h2 className="text-base font-bold text-white/90">
              <span className="md:hidden text-gradient font-extrabold tracking-wide mr-1.5">NIRO</span>
              Messages
            </h2>
          </div>
        </div>

        {/* Story Rings Bar (Feature #13) */}
        <div className="flex items-center gap-2.5 overflow-x-auto scrollbar-hide pb-2.5 mb-1">
          <button
            onClick={() => setActiveSection('status')}
            className="flex flex-col items-center gap-1 flex-shrink-0"
          >
            <div className="relative w-11 h-11 rounded-full p-0.5 bg-gradient-to-tr from-cyan-400 via-violet-500 to-pink-400">
              <Avatar name={user?.name || 'Me'} avatar={user?.avatar} id={user?._id} size="sm" />
              <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-brand-600 text-white flex items-center justify-center ring-2 ring-white/80">
                <Plus size={10} />
              </span>
            </div>
            <span className="text-[9px] font-semibold text-white/65 max-w-[46px] truncate">Story</span>
          </button>

          {storyGroups.filter((g) => !g.isMine).map((g) => (
            <button
              key={g.user._id}
              onClick={() => setActiveSection('status')}
              className="flex flex-col items-center gap-1 flex-shrink-0"
            >
              <div className={`w-11 h-11 rounded-full p-0.5 flex items-center justify-center ${g.hasUnseen ? 'bg-gradient-to-tr from-cyan-400 via-brand-500 to-fuchsia-500' : 'bg-white/25'}`}>
                <Avatar name={g.user.name} avatar={g.user.avatar} id={g.user._id} size="sm" />
              </div>
              <span className="text-[9px] font-medium text-white/70 max-w-[48px] truncate">{g.user.name.split(' ')[0]}</span>
            </button>
          ))}
        </div>

        {/* Quick Tools Pills: Saved Notes, @niro AI, Hidden Vault */}
        <div className="flex gap-1.5 mb-2.5">
          <button
            onClick={() => setShowNotes(true)}
            className="flex-1 py-1.5 px-2 rounded-full glass-pill-btn text-[10px] font-semibold flex items-center justify-center gap-1 text-white/85"
          >
            <Bookmark size={11} className="text-brand-400" /> Notes
          </button>
          <button
            onClick={() => setShowAI(true)}
            className="flex-1 py-1.5 px-2 rounded-full glass-pill-btn text-[10px] font-semibold flex items-center justify-center gap-1 text-white/85"
          >
            <Sparkles size={11} className="text-cyan-400" /> @niro AI
          </button>
          <button
            onClick={toggleVault}
            className={`flex-1 py-1.5 px-2 rounded-full glass-pill-btn text-[10px] font-semibold flex items-center justify-center gap-1 ${
              vaultUnlocked ? 'text-emerald-400' : 'text-white/85'
            }`}
          >
            <Lock size={11} /> {vaultUnlocked ? 'Exit' : `Vault${lockedChatIds.length ? ` (${lockedChatIds.length})` : ''}`}
          </button>
        </div>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/30" />
          <input
            className="input pl-9 py-2 text-sm"
            placeholder={searchMode === 'chats' ? 'Search conversations…' : 'Search all messages…'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex gap-1 mt-2 p-0.5 rounded-xl bg-white/[0.05]">
          {(['chats', 'messages'] as const).map((m) => (
            <button
              key={m}
              onClick={() => setSearchMode(m)}
              className={`flex-1 py-1 rounded-lg text-[11px] font-semibold capitalize transition-colors ${
                searchMode === m ? 'bg-brand-600 text-white' : 'text-white/50 hover:text-white'
              }`}
            >
              {m === 'chats' ? 'Chats' : 'All Messages'}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto px-2 pb-4 space-y-0.5">
        {searchMode === 'messages' ? (
          searchingGlobal ? (
            <div className="flex justify-center py-10"><Spinner size={20} className="text-brand-400" /></div>
          ) : !search.trim() ? (
            <p className="text-center text-xs text-white/40 py-10 px-4">Type any keyword to search across all your chats and groups.</p>
          ) : globalResults.length === 0 ? (
            <p className="text-center text-xs text-white/40 py-10 px-4">No matching messages found.</p>
          ) : (
            <div className="space-y-1">
              {globalResults.map((m) => (
                <button
                  key={m._id}
                  onClick={() => {
                    if (m.convType === 'group') {
                      setActiveSection('groups');
                      setActiveGroup(m.conversationId);
                    } else {
                      setActiveSection('chats');
                      setActiveConv(m.conversationId);
                    }
                    setMobilePanel('chat');
                  }}
                  className="w-full text-left p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 mb-0.5">
                    <span className="text-xs font-semibold text-white/90 flex items-center gap-1 truncate">
                      {m.convType === 'group' ? <Hash size={11} className="text-brand-400" /> : <UserIcon size={11} className="text-emerald-400" />}
                      {m.senderName}
                    </span>
                    <span className="text-[10px] text-white/35 flex-shrink-0">{formatConvTime(m.createdAt)}</span>
                  </div>
                  <p className="text-xs text-white/55 truncate">{m.content}</p>
                </button>
              ))}
            </div>
          )
        ) : (
        <>
        {loading && <ShimmerRows count={6} />}
        {!loading && filtered.length === 0 && (
          <div className="text-center py-16 px-4">
            <div className="w-14 h-14 rounded-2xl mx-auto mb-3 flex items-center justify-center"
              style={{ background: 'rgba(99,102,241,0.12)', border: '1px solid rgba(99,102,241,0.2)' }}>
              <MessageSquarePlus size={24} className="text-brand-400" />
            </div>
            <p className="text-sm text-white/50">No conversations yet</p>
            <p className="text-xs text-white/30 mt-1">Add a friend to start chatting</p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {filtered.map((conv) => {
            const other = getOther(conv);
            if (!other) return null;
            const isActive = conv._id === activeConvId;
            const lastMsg  = conv.lastMessage;

            return (
              <motion.button
                key={conv._id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                onClick={() => handleSelect(conv._id)}
                className="w-full text-left"
              >
                <div className={`flex items-center gap-3 px-3 py-3 rounded-2xl transition-all ${
                  isActive
                    ? 'conv-item active'
                    : 'conv-item'
                }`}>
                  <Avatar name={other.name} avatar={other.avatar} id={other._id} size="sm" online={other.isOnline} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm font-semibold truncate flex items-center gap-1 ${isActive ? 'text-brand-300' : 'text-white/90'}`}>
                        <span className="truncate">{other.name}</span>
                        {mutedIds.includes(conv._id) && <BellOff size={11} className="text-white/35 flex-shrink-0" />}
                      </span>
                      {lastMsg && (
                        <span className="text-[10px] text-white/35 flex-shrink-0">
                          {formatConvTime(lastMsg.createdAt)}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <span className="text-xs text-white/45 truncate">
                        {formatMessagePreview(lastMsg)}
                      </span>
                      {(conv.unreadCount ?? 0) > 0 && (
                        <span className="flex-shrink-0 min-w-[18px] h-[18px] text-white text-[10px] font-bold rounded-full flex items-center justify-center px-1"
                          style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)' }}>
                          {conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </motion.button>
            );
          })}
        </AnimatePresence>
        </>
        )}
      </div>

      <SavedNotesModal open={showNotes} onClose={() => setShowNotes(false)} />
      <NiroAssistantModal open={showAI} onClose={() => setShowAI(false)} />
    </div>
  );
}
