import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { Toaster } from 'react-hot-toast';
import toast from 'react-hot-toast';
import { AnimatePresence, motion } from 'framer-motion';
import { useAppStore } from './store/useAppStore';
import AuthPage from './components/auth/AuthPage';
import Sidebar from './components/layout/Sidebar';
import MiddlePanel from './components/layout/MiddlePanel';
import Avatar from './components/layout/Avatar';
import Spinner from './components/layout/Spinner';
import AppLockScreen from './components/layout/AppLockScreen';
import UserProfileModal from './components/profile/UserProfileModal';
import api, { authApi, callsApi } from './lib/api';
import { getPusher } from './lib/pusher';
import { applyChatTheme } from './lib/themes';
import {
  closeCallNotification,
  isPushSubscribed,
  isPushSupported,
  playMessageSound,
  showCallNotification,
  showMessageNotification,
  subscribeToPhonePush,
  unlockAudio,
} from './lib/notifications';
import type { AuthUser, Message } from './types';
import IncomingCall from './components/call/IncomingCall';
import CallModal, { type CallState, type CallSignal } from './components/call/CallModal';

// Code-split heavy panes for instant initial page load
// (IncomingCall & CallModal are eagerly imported so open tabs NEVER miss a call after a deploy!)
const ChatWindow = lazy(() => import('./components/chat/ChatWindow'));
const GroupChatWindow = lazy(() => import('./components/groups/GroupChatWindow'));
const AdminPanel = lazy(() => import('./components/admin/AdminPanel'));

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
        <div className="min-h-screen flex items-center justify-center p-6 bg-black">
          <div className="card p-8 max-w-md w-full text-center">
            <h2 className="text-lg font-bold text-white mb-2">Something went wrong</h2>
            <p className="text-sm text-white/60 mb-5">{this.state.message}</p>
            <button className="btn-primary w-full" onClick={() => window.location.reload()}>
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
    const meta = document.getElementById('niro-theme-color');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#06060b' : '#d9ddff');
  }, [theme]);

  const chatPane = (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center glass-chat">
          <Spinner size={24} className="text-brand-400" />
        </div>
      }
    >
      {activeGroupId ? <GroupChatWindow /> : <ChatWindow />}
    </Suspense>
  );

  return (
    <div className="flex h-full w-full overflow-hidden relative">
      {/* Desktop layout — zero admin button exposed to users */}
      <div className="hidden md:flex h-full w-full relative z-10 min-h-0 p-2">
        <div className="h-full flex rounded-3xl overflow-hidden glass-shell w-full min-h-0">
          <Sidebar />
          <MiddlePanel />
          <div className="flex-1 flex flex-col min-h-0 min-w-0">
            {chatPane}
          </div>
        </div>
      </div>

      {/* Mobile layout (with floating iPhone Liquid Glass tab pill!) */}
      <div className="flex md:hidden h-full w-full flex-col relative z-10 min-h-0">
        <div className={`flex-1 overflow-hidden relative min-h-0 ${mobilePanel !== 'chat' ? 'pb-[84px]' : ''}`}>
          {mobilePanel === 'chat' ? (
            <div className="h-full w-full flex flex-col min-h-0">{chatPane}</div>
          ) : (
            <div className="h-full w-full flex flex-col min-h-0">
              <MiddlePanel />
            </div>
          )}
        </div>
        {mobilePanel !== 'chat' && (
          <div className="fixed left-0 right-0 bottom-0 z-40 pointer-events-none px-3" style={{ paddingBottom: 'max(0.6rem, env(safe-area-inset-bottom))' }}>
            <div className="pointer-events-auto">
              <Sidebar compact />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function InnerApp() {
  const {
    user, token, setAuth, theme, chatAccent, chatWallpaper,
    appLockPin, biometricEnabled, biometricCredId,
    pendingCall, setPendingCall, totalUnread,
  } = useAppStore();
  const [incomingCall, setIncomingCall] = useState<CallState | null>(null);
  const [activeCall, setActiveCall] = useState<CallState | null>(null);
  const hasAppLock = Boolean(appLockPin || (biometricEnabled && biometricCredId));
  const [appUnlocked, setAppUnlocked] = useState(() => {
    const s = useAppStore.getState();
    return !(s.appLockPin || (s.biometricEnabled && s.biometricCredId));
  });
  const hiddenAtRef = useRef<number | null>(null);
  const [showAdmin, setShowAdmin] = useState(
    () => window.location.pathname === '/admin' || window.location.hash === '#admin'
  );

  // Sync customizable chat accent & wallpaper CSS variables
  useEffect(() => {
    applyChatTheme(chatAccent, chatWallpaper, theme);
  }, [chatAccent, chatWallpaper, theme]);

  // If user clears PIN and biometrics, ensure unlocked
  useEffect(() => {
    if (!hasAppLock) setAppUnlocked(true);
  }, [hasAppLock]);

  // Re-lock after app stays in background for 60s+ (skipped during active calls)
  useEffect(() => {
    const onVis = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
      } else if (hiddenAtRef.current && Date.now() - hiddenAtRef.current > 60_000) {
        hiddenAtRef.current = null;
        const s = useAppStore.getState();
        if (
          s.user &&
          !activeCallRef.current &&
          (s.appLockPin || (s.biometricEnabled && s.biometricCredId))
        ) {
          setAppUnlocked(false);
        }
      } else {
        hiddenAtRef.current = null;
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Allow opening the hidden Admin Portal directly via /admin or #admin
  useEffect(() => {
    const sync = () => {
      if (window.location.pathname === '/admin' || window.location.hash === '#admin') {
        setShowAdmin(true);
      }
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    return () => {
      window.removeEventListener('hashchange', sync);
      window.removeEventListener('popstate', sync);
    };
  }, []);
  const [showPushBanner, setShowPushBanner] = useState(false);
  const [enablingPush, setEnablingPush] = useState(false);

  // Prompt logged-in users once to enable background phone notifications if not subscribed yet
  useEffect(() => {
    if (!user || !token || !isPushSupported()) {
      setShowPushBanner(false);
      return;
    }
    if (sessionStorage.getItem('nnp_push_dismissed') === '1') return;
    isPushSubscribed().then((subbed) => {
      if (!subbed) setShowPushBanner(true);
    });
  }, [user, token]);

  async function handleEnablePushBanner() {
    setEnablingPush(true);
    try {
      const r = await subscribeToPhonePush();
      if (r.ok) {
        toast.success('Phone notifications enabled! You will now get alerts outside the app.');
        setShowPushBanner(false);
      } else {
        toast.error(r.reason || 'Could not enable notifications');
      }
    } finally {
      setEnablingPush(false);
    }
  }
  const callSignalRef = useRef<((sig: CallSignal) => void) | null>(null);
  const activeCallRef = useRef<CallState | null>(null);
  const seenSignalIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    document.title = totalUnread > 0 ? `(${totalUnread}) NIRO` : 'NIRO';
  }, [totalUnread]);

  useEffect(() => {
    if (pendingCall) {
      setActiveCall(pendingCall);
      setPendingCall(null);
    }
  }, [pendingCall, setPendingCall]);

  // Restore session & register device in Active Devices
  useEffect(() => {
    const storedToken = localStorage.getItem('nnp_token');
    if (storedToken && !user) {
      authApi.me()
        .then((r) => setAuth(r.data as AuthUser, storedToken))
        .catch(() => {
          localStorage.removeItem('nnp_token');
          localStorage.removeItem('nnp_user');
        });
    }
  }, []);

  useEffect(() => {
    if (!user || !token) return;
    let sid = localStorage.getItem('niro_session_id');
    if (!sid) {
      sid = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
      localStorage.setItem('niro_session_id', sid);
    }
    const ua = navigator.userAgent || '';
    const deviceLabel = /iPhone/i.test(ua)
      ? 'iPhone'
      : /iPad/i.test(ua)
      ? 'iPad'
      : /Android/i.test(ua)
      ? 'Android Phone'
      : /Windows/i.test(ua)
      ? 'Windows PC'
      : /Mac/i.test(ua)
      ? 'Mac'
      : 'Web Browser';
    api.post('/sessions/ping', { sessionId: sid, deviceLabel }).catch((err) => {
      if (err?.response?.data?.revoked) {
        useAppStore.getState().clearAuth();
      }
    });
    // Flush any due scheduled messages opportunistically
    api.post('/scheduled/flush').catch(() => {});
  }, [user, token]);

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
      } else if (p.kind === 'friend-request') {
        store.setActiveSection('friends');
        store.setMobilePanel('list');
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, []);

  // Personal Pusher channel for friend requests, calls, and message notifications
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

      if (data.kind === 'dm' && data.convId) {
        store.addConversationMessage(data.convId, data.message, !isViewingChat || tabHidden);
      } else if (data.kind === 'group' && data.groupId) {
        store.addGroupMessage(data.groupId, data.message, !isViewingChat || tabHidden);
      }

      const targetId = data.kind === 'dm' ? data.convId : data.groupId;
      const isMuted = Boolean(targetId && store.mutedIds.includes(targetId));

      if (!isMuted && (!isViewingChat || tabHidden)) {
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
                onClick={() => { toast.dismiss(t.id); jumpToChat(); }}
                className={`glass-strong rounded-2xl px-3.5 py-2.5 flex items-center gap-3 max-w-xs w-full text-left shadow-2xl ${
                  t.visible ? 'opacity-100' : 'opacity-0'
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
            { duration: 4000 }
          );
        }
      }
    });

    const handleIncomingSignal = async (data: {
      id?: string;
      signalId?: string;
      fetchRef?: boolean;
      from: { id: string; name: string; avatar?: string };
      type: string;
      payload: unknown;
      convId: string;
      callType: 'voice' | 'video';
    }) => {
      const sigId = data.signalId || data.id;
      if (sigId) {
        if (seenSignalIdsRef.current.has(sigId)) return;
        seenSignalIdsRef.current.add(sigId);
        if (seenSignalIdsRef.current.size > 200) {
          const first = seenSignalIdsRef.current.values().next().value;
          if (first) seenSignalIdsRef.current.delete(first);
        }
      }

      // If Pusher only sent a reference because SDP exceeded 5 KB, fetch the full signal from Postgres!
      let full = data;
      if (data.fetchRef && sigId) {
        try {
          const r = await callsApi.getSignal(sigId);
          full = r.data;
        } catch (err) {
          console.error('[call-signal] failed to fetch full SDP:', err);
          return;
        }
      }

      if (full.type === 'call-offer') {
        if (activeCallRef.current) {
          callsApi.signal({
            toUserId: full.from.id,
            type: 'call-busy',
            convId: full.convId,
            callType: full.callType ?? 'voice',
          }).catch(() => {});
          return;
        }
        setIncomingCall({
          type: full.callType ?? 'voice',
          convId: full.convId,
          remoteUser: { id: full.from.id, name: full.from.name, avatar: full.from.avatar },
          direction: 'incoming',
          offer: full.payload as RTCSessionDescriptionInit,
        });
        if (useAppStore.getState().notificationsEnabled) {
          showCallNotification({
            callerName: full.from.name,
            callType: full.callType ?? 'voice',
            avatar: full.from.avatar,
            convId: full.convId,
          });
        }
      } else {
        if (full.type === 'call-end') {
          setIncomingCall((cur) => (cur && cur.remoteUser.id === full.from.id ? null : cur));
          closeCallNotification();
        }
        callSignalRef.current?.({ type: full.type, payload: full.payload });
      }
    };

    userChannel.bind('call-signal', handleIncomingSignal);

    userChannel.bind('account-restricted', (data: { message?: string }) => {
      toast.error(data?.message || 'Your account has been restricted by an admin', { duration: 6000 });
      useAppStore.getState().clearAuth();
    });

    userChannel.bind('admin-announcement', (data: { title?: string; message?: string }) => {
      if (useAppStore.getState().soundEnabled) playMessageSound();
      toast(`${data.title || 'Announcement'}: ${data.message || ''}`, { icon: '📢', duration: 7000 });
    });

    // Fallback poll for missed/delayed call signals (handles mobile Wi-Fi switches & Pusher hiccups!)
    const pollSignals = () => {
      if (document.hidden) return;
      callsApi.getPendingSignals()
        .then((r) => {
          const list = r.data?.signals || [];
          for (const sig of list) handleIncomingSignal(sig);
        })
        .catch(() => {});
    };
    const pollInterval = setInterval(pollSignals, 2000);
    window.addEventListener('focus', pollSignals);
    document.addEventListener('visibilitychange', pollSignals);
    pollSignals();

    return () => {
      clearInterval(pollInterval);
      window.removeEventListener('focus', pollSignals);
      document.removeEventListener('visibilitychange', pollSignals);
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
          duration: 3000,
          style: {
            background: theme === 'dark' ? '#101016' : '#ffffff',
            color: theme === 'dark' ? '#f4f4f5' : '#0f172a',
            border: theme === 'dark' ? '1px solid rgba(255,255,255,0.12)' : '1px solid rgba(15,23,42,0.1)',
            borderRadius: '14px',
            fontSize: '13px',
            fontWeight: '500',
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
              transition={{ duration: 0.15 }}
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
              transition={{ duration: 0.15 }}
            >
              <MainContent />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* One-tap prompt to enable real background phone notifications */}
      <AnimatePresence>
        {user && showPushBanner && !showAdmin && (
          <motion.div
            initial={{ y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 40, opacity: 0 }}
            className="fixed bottom-16 md:bottom-4 left-3 right-3 md:left-auto md:right-4 md:max-w-sm z-[180] glass-strong rounded-2xl p-3.5 flex items-center gap-3 shadow-2xl"
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-white">Enable phone alerts</p>
              <p className="text-[11px] text-white/55">Get messages & calls even when the app is closed.</p>
            </div>
            <button
              onClick={() => {
                sessionStorage.setItem('nnp_push_dismissed', '1');
                setShowPushBanner(false);
              }}
              className="text-[11px] text-white/50 hover:text-white px-2 py-1"
            >
              Later
            </button>
            <button
              onClick={handleEnablePushBanner}
              disabled={enablingPush}
              className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-500 text-white text-xs font-semibold flex-shrink-0 disabled:opacity-50"
            >
              {enablingPush ? '…' : 'Enable'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Global Viewable User Profile Modal */}
      <UserProfileModal />

      {/* App Lock (Fingerprint / Face ID / 4-digit PIN) */}
      {user && hasAppLock && !appUnlocked && !showAdmin && (
        <AppLockScreen
          expectedPin={appLockPin}
          biometricEnabled={biometricEnabled}
          biometricCredId={biometricCredId}
          onUnlock={() => setAppUnlocked(true)}
        />
      )}

      {/* Admin Portal */}
      {showAdmin && (
        <Suspense fallback={<div className="fixed inset-0 z-[220] bg-black flex items-center justify-center"><Spinner size={28} className="text-brand-400" /></div>}>
          <AdminPanel onClose={() => setShowAdmin(false)} />
        </Suspense>
      )}

      {/* Incoming call (eagerly loaded — never dropped on chunk hash updates) */}
      <AnimatePresence>
        {incomingCall && !activeCall && (
          <IncomingCall
            call={incomingCall}
            onAccept={() => {
              unlockAudio();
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

      {/* Active call (eagerly loaded) */}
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
