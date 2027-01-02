import React, { useEffect, useRef, useState } from 'react';
import { Toaster } from 'react-hot-toast';
import toast from 'react-hot-toast';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from './store/useAppStore';
import AuthPage from './components/auth/AuthPage';
import Sidebar from './components/layout/Sidebar';
import MiddlePanel from './components/layout/MiddlePanel';
import ChatWindow from './components/chat/ChatWindow';
import GroupChatWindow from './components/groups/GroupChatWindow';
import Avatar from './components/layout/Avatar';
import { authApi, callsApi } from './lib/api';
import { getPusher } from './lib/pusher';
import {
  closeCallNotification,
  playMessageSound,
  showCallNotification,
  showMessageNotification,
} from './lib/notifications';
import type { AuthUser, Message } from './types';
import IncomingCall from './components/call/IncomingCall';
import CallModal, { type CallState, type CallSignal } from './components/call/CallModal';

class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error?.message || 'Unexpected error' };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="glass-strong rounded-3xl p-8 max-w-md w-full text-center">
            <h2 className="text-lg font-bold text-white mb-2">Something went wrong</h2>
            <p className="text-sm text-white/60 mb-5">{this.state.message}</p>
            <button
              className="btn-primary w-full"
              onClick={() => window.location.reload()}
            >
              Reload app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface MessageNotifyPayload {
  kind: 'dm' | 'group';
  convId?: string;
  groupId?: string;
  groupName?: string;
  sender: { id: string; name: string; avatar?: string };
  message: Message;
}

function MainContent() {
  const { mobilePanel, theme } = useAppStore();
  const activeGroupId = useAppStore((s) => s.activeGroupId);

  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') html.classList.add('dark');
    else html.classList.remove('dark');
  }, [theme]);

  const chatPane = activeGroupId ? <GroupChatWindow /> : <ChatWindow />;

  return (
    <div className="flex h-full w-full overflow-hidden relative">
      {/* Ambient aurora glow orbs */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-24 -left-24 w-[620px] h-[620px] rounded-full orb-drift"
          style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.22), transparent 68%)', filter: 'blur(90px)' }}
        />
        <div
          className="absolute -bottom-32 -right-24 w-[540px] h-[540px] rounded-full orb-drift-reverse"
          style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.20), transparent 68%)', filter: 'blur(90px)' }}
        />
        <div
          className="absolute top-1/3 left-1/2 w-[380px] h-[380px] -translate-x-1/2 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.09), transparent 70%)', filter: 'blur(80px)' }}
        />
      </div>

      {/* Desktop layout */}
      <div className="hidden md:flex h-full w-full relative z-10 min-h-0 p-2 gap-2">
        <div className="h-full flex rounded-3xl overflow-hidden glass-shell w-full min-h-0">
          <Sidebar />
          <MiddlePanel />
          <div className="flex-1 flex flex-col min-h-0 min-w-0">
            {chatPane}
          </div>
        </div>
      </div>

      {/* Mobile layout */}
      <div className="flex md:hidden h-full w-full flex-col relative z-10 min-h-0">
        <div className="flex-1 overflow-hidden relative min-h-0">
          <AnimatePresence initial={false} mode="wait">
            {mobilePanel === 'sidebar' && (
              <motion.div
                key="sidebar"
                className="absolute inset-0 flex flex-col"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              >
                <div className="flex-1 overflow-y-auto min-h-0">
                  <MiddlePanel />
                </div>
              </motion.div>
            )}
            {mobilePanel === 'list' && (
              <motion.div
                key="list"
                className="absolute inset-0"
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              >
                <MiddlePanel />
              </motion.div>
            )}
            {mobilePanel === 'chat' && (
              <motion.div
                key="chat"
                className="absolute inset-0"
                initial={{ x: '100%' }}
                animate={{ x: 0 }}
                exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}
              >
                {chatPane}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        {mobilePanel !== 'chat' && <Sidebar compact />}
      </div>
    </div>
  );
}

function InnerApp() {
  const { user, token, setAuth, theme, pendingCall, setPendingCall, totalUnread } = useAppStore();
  const [incomingCall, setIncomingCall] = useState<CallState | null>(null);
  const [activeCall, setActiveCall] = useState<CallState | null>(null);
  const callSignalRef = useRef<((sig: CallSignal) => void) | null>(null);
  const activeCallRef = useRef<CallState | null>(null);

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  // Update browser tab title with live unread count
  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) Naanga Naalu Peru` : 'Naanga Naalu Peru';
  }, [totalUnread]);

  // When ChatWindow sets pendingCall, promote it to activeCall
  useEffect(() => {
    if (pendingCall) {
      setActiveCall(pendingCall);
      setPendingCall(null);
    }
  }, [pendingCall, setPendingCall]);

  // Restore session
  useEffect(() => {
    const storedToken = localStorage.getItem('nnp_token');
    if (storedToken && !user) {
      authApi.me()
        .then((r) => {
          setAuth(r.data as AuthUser, storedToken);
        })
        .catch(() => {
          localStorage.removeItem('nnp_token');
          localStorage.removeItem('nnp_user');
        });
    }
  }, []);

  // Listen for Service Worker notification clicks
  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'nnp-notification-click') return;
      const p = event.data.payload || {};
      const store = useAppStore.getState();
      if (p.kind === 'dm' && p.convId) {
        store.setActiveSection('chats');
        store.setActiveConv(p.convId);
        store.setMobilePanel('chat');
      } else if (p.kind === 'group' && p.groupId) {
        store.setActiveSection('groups');
        store.setActiveGroup(p.groupId);
        store.setMobilePanel('chat');
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Set up personal Pusher channel for friend requests, calls, and message notifications
  useEffect(() => {
    if (!user || !token) return;
    const pusher = getPusher();
    (window as unknown as { __nnpUserId?: string }).__nnpUserId = user._id;

    const userChannel = pusher.subscribe(`private-user-${user._id}`);

    userChannel.bind('friend-request', (data: { from: { name: string } }) => {
      const store = useAppStore.getState();
      if (store.soundEnabled) playMessageSound();
      toast(`${data.from.name} sent you a friend request`, { icon: '👋' });
      if (store.notificationsEnabled && (document.hidden || !document.hasFocus())) {
        showMessageNotification({
          title: 'New Friend Request',
          body: `${data.from.name} wants to connect with you`,
          tag: 'nnp-friend-req',
        });
      }
    });

    userChannel.bind('new-message-notify', (data: MessageNotifyPayload) => {
      if (data.sender.id === user._id) return;
      const store = useAppStore.getState();
      const isViewingChat =
        (data.kind === 'dm' && store.activeConvId === data.convId) ||
        (data.kind === 'group' && store.activeGroupId === data.groupId);
      const tabHidden = document.hidden || !document.hasFocus();

      // Always keep sidebar preview & unread counts fresh
      if (data.kind === 'dm' && data.convId) {
        store.addConversationMessage(data.convId, data.message, !isViewingChat || tabHidden);
      } else if (data.kind === 'group' && data.groupId) {
        store.addGroupMessage(data.groupId, data.message, !isViewingChat || tabHidden);
      }

      if (!isViewingChat || tabHidden) {
        const preview = data.message.type === 'text'
          ? data.message.content
          : data.message.type === 'image'
          ? '📷 Photo'
          : `📎 ${data.message.fileName ?? 'Attachment'}`;

        const title = data.kind === 'group'
          ? `${data.groupName ?? 'Group'} • ${data.sender.name}`
          : data.sender.name;

        if (store.soundEnabled) playMessageSound();

        const jumpToChat = () => {
          const s = useAppStore.getState();
          if (data.kind === 'dm' && data.convId) {
            s.setActiveSection('chats');
            s.setActiveConv(data.convId);
            s.setMobilePanel('chat');
          } else if (data.kind === 'group' && data.groupId) {
            s.setActiveSection('groups');
            s.setActiveGroup(data.groupId);
            s.setMobilePanel('chat');
          }
        };

        if (store.notificationsEnabled && tabHidden) {
          showMessageNotification({
            title,
            body: preview,
            icon: data.sender.avatar,
            tag: data.kind === 'dm' ? `conv-${data.convId}` : `group-${data.groupId}`,
            data: { kind: data.kind, convId: data.convId, groupId: data.groupId },
            onClick: jumpToChat,
          });
        } else if (!isViewingChat) {
          toast.custom(
            (t) => (
              <button
                onClick={() => {
                  toast.dismiss(t.id);
                  jumpToChat();
                }}
                className={`glass-strong rounded-2xl px-3.5 py-2.5 flex items-center gap-3 max-w-xs w-full text-left shadow-2xl transition-all hover:scale-[1.02] ${
                  t.visible ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-2'
                }`}
              >
                <Avatar name={data.sender.name} avatar={data.sender.avatar} id={data.sender.id} size="sm" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-white truncate">{title}</p>
                  <p className="text-xs text-white/65 truncate">{preview}</p>
                </div>
                <span className="text-[10px] font-semibold text-brand-300 px-2 py-0.5 rounded-full bg-brand-500/20 flex-shrink-0">
                  Open
                </span>
              </button>
            ),
            { duration: 4500 }
          );
        }
      }
    });

    userChannel.bind(
      'call-signal',
      (data: {
        from: { id: string; name: string; avatar?: string };
        type: string;
        payload: unknown;
        convId: string;
        callType: 'voice' | 'video';
      }) => {
        if (data.type === 'call-offer') {
          // If already on a call, send busy signal automatically
          if (activeCallRef.current) {
            callsApi.signal({
              toUserId: data.from.id,
              type: 'call-busy',
              convId: data.convId,
              callType: data.callType ?? 'voice',
            }).catch(() => {});
            return;
          }

          const callObj: CallState = {
            type: data.callType ?? 'voice',
            convId: data.convId,
            remoteUser: { id: data.from.id, name: data.from.name, avatar: data.from.avatar },
            direction: 'incoming',
            offer: data.payload as RTCSessionDescriptionInit,
          };
          setIncomingCall(callObj);

          if (useAppStore.getState().notificationsEnabled) {
            showCallNotification({
              callerName: data.from.name,
              callType: data.callType ?? 'voice',
              avatar: data.from.avatar,
              convId: data.convId,
            });
          }
        } else {
          // Caller hung up before we answered
          if (data.type === 'call-end') {
            setIncomingCall((cur) => (cur && cur.remoteUser.id === data.from.id ? null : cur));
            closeCallNotification();
          }
          // Forward answer / ice-candidate / call-end / call-reject / call-busy to active CallModal
          callSignalRef.current?.({ type: data.type, payload: data.payload });
        }
      }
    );

    return () => {
      userChannel.unbind_all();
      pusher.unsubscribe(`private-user-${user._id}`);
    };
  }, [user, token]);

  useEffect(() => {
    if (theme === 'dark') document.documentElement.classList.add('dark');
    else document.documentElement.classList.remove('dark');
  }, [theme]);

  return (
    <>
      <Toaster
        position="top-center"
        gutter={8}
        toastOptions={{
          duration: 3200,
          style: {
            background: theme === 'dark' ? 'rgba(13, 18, 38, 0.85)' : 'rgba(255, 255, 255, 0.88)',
            color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
            backdropFilter: 'blur(24px) saturate(180%)',
            WebkitBackdropFilter: 'blur(24px) saturate(180%)',
            border: theme === 'dark' ? '1px solid rgba(255,255,255,0.14)' : '1px solid rgba(99,102,241,0.18)',
            borderRadius: '16px',
            fontSize: '13px',
            fontWeight: '500',
            boxShadow: '0 12px 36px rgba(0,0,0,0.35)',
          },
        }}
      />

      <div className="h-full w-full overflow-hidden">
        <AnimatePresence mode="wait">
          {!user ? (
            <motion.div
              key="auth"
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <AuthPage />
            </motion.div>
          ) : (
            <motion.div
              key="app"
              className="absolute inset-0"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <MainContent />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Incoming call notification */}
      <AnimatePresence>
        {incomingCall && !activeCall && (
          <IncomingCall
            call={incomingCall}
            onAccept={() => {
              closeCallNotification();
              setActiveCall(incomingCall);
              setIncomingCall(null);
            }}
            onReject={() => {
              closeCallNotification();
              callsApi.signal({
                toUserId: incomingCall.remoteUser.id,
                type: 'call-reject',
                convId: incomingCall.convId,
                callType: incomingCall.type,
              }).catch(() => {});
              setIncomingCall(null);
            }}
          />
        )}
      </AnimatePresence>

      {/* Active call modal */}
      <AnimatePresence>
        {activeCall && (
          <CallModal
            call={activeCall}
            onClose={() => {
              closeCallNotification();
              setActiveCall(null);
            }}
            onSignalRef={callSignalRef}
          />
        )}
      </AnimatePresence>
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <InnerApp />
    </ErrorBoundary>
  );
}
