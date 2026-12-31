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
import { authApi } from './lib/api';
import { callsApi } from './lib/api';
import { getPusher } from './lib/pusher';
import type { AuthUser } from './types';
import IncomingCall from './components/call/IncomingCall';
import CallModal, { type CallState, type CallSignal } from './components/call/CallModal';

function MainContent() {
  const {
    activeConvId, activeGroupId, mobilePanel, setMobilePanel, theme
  } = useAppStore();

  const hasChat = activeConvId !== null || activeGroupId !== null;

  // Apply theme class to <html>
  useEffect(() => {
    const html = document.documentElement;
    if (theme === 'dark') {
      html.classList.add('dark');
    } else {
      html.classList.remove('dark');
    }
  }, [theme]);

  const chatPane = activeGroupId ? <GroupChatWindow /> : <ChatWindow />;

  return (
    <div className="flex h-full w-full overflow-hidden relative">
      {/* Ambient orbs — absolutely positioned, behind content, never affect layout */}
      <div
        className="pointer-events-none fixed inset-0 z-0"
        aria-hidden="true"
      >
        <div className="absolute top-0 left-0 w-[600px] h-[600px] -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(99,102,241,0.15), transparent)', filter: 'blur(80px)' }} />
        <div className="absolute bottom-0 right-0 w-[500px] h-[500px] translate-x-1/3 translate-y-1/3 rounded-full"
          style={{ background: 'radial-gradient(circle, rgba(139,92,246,0.12), transparent)', filter: 'blur(80px)' }} />
      </div>

      {/* Desktop layout — three columns, all full height, no overflow */}
      <div className="hidden md:flex h-full w-full relative z-10 min-h-0">
        <Sidebar />
        <MiddlePanel />
        <div className="flex-1 flex flex-col min-h-0 min-w-0">
          {chatPane}
        </div>
      </div>

      {/* Mobile layout */}
      <div className="flex md:hidden h-full w-full flex-col relative z-10 min-h-0">
        <div className="flex-1 overflow-hidden relative min-h-0">
          <AnimatePresence initial={false} mode="wait">
            {mobilePanel === 'sidebar' && (
              <motion.div key="sidebar" className="absolute inset-0 flex flex-col"
                initial={{ x: '-100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
                <Sidebar compact />
                <div className="flex-1 overflow-y-auto min-h-0">
                  <MiddlePanel />
                </div>
              </motion.div>
            )}
            {mobilePanel === 'list' && (
              <motion.div key="list" className="absolute inset-0"
                initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '-100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
                <MiddlePanel />
              </motion.div>
            )}
            {mobilePanel === 'chat' && (
              <motion.div key="chat" className="absolute inset-0"
                initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
                transition={{ type: 'spring', stiffness: 300, damping: 30 }}>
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

export default function App() {
  const { user, token, setAuth, theme, pendingCall, setPendingCall } = useAppStore();
  const [incomingCall, setIncomingCall] = useState<CallState | null>(null);
  const [activeCall, setActiveCall]     = useState<CallState | null>(null);
  const callSignalRef = useRef<((sig: CallSignal) => void) | null>(null);

  // When ChatWindow sets pendingCall, promote it to activeCall
  useEffect(() => {
    if (pendingCall) {
      setActiveCall(pendingCall);
      setPendingCall(null);
    }
  }, [pendingCall]);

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

  // Set up presence channel and user channel after login
  useEffect(() => {
    if (!user || !token) return;
    const pusher = getPusher();
    // Expose user id for CallModal's signaling listener
    (window as any).__nnpUserId = user._id;

    const userChannel = pusher.subscribe(`private-user-${user._id}`);
    userChannel.bind('friend-request', (data: { from: { name: string } }) => {
      toast(`${data.from.name} sent you a friend request`, { icon: '👋' });
    });
    userChannel.bind('call-signal', (data: { from: { id: string; name: string }; type: string; payload: unknown; convId: string; callType: 'voice' | 'video' }) => {
      if (data.type === 'call-offer') {
        // Incoming call — show the notification
        setIncomingCall({
          type: data.callType ?? 'voice',
          convId: data.convId,
          remoteUser: { id: data.from.id, name: data.from.name },
          direction: 'incoming',
          offer: data.payload as RTCSessionDescriptionInit,
        });
      } else {
        // answer / ice-candidate / call-end — forward to active CallModal
        callSignalRef.current?.({ type: data.type, payload: data.payload });
      }
    });

    return () => {
      userChannel.unbind_all();
      pusher.unsubscribe(`private-user-${user._id}`);
    };
  }, [user, token]);

  // Apply theme on mount
  useEffect(() => {
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  return (
    <>
      <Toaster
        position="top-center"
        gutter={8}
        toastOptions={{
          duration: 3000,
          style: {
            background: theme === 'dark' ? '#1e293b' : '#fff',
            color: theme === 'dark' ? '#f1f5f9' : '#0f172a',
            border: `1px solid ${theme === 'dark' ? 'rgba(99,102,241,0.2)' : '#e2e8f0'}`,
            borderRadius: '12px',
            fontSize: '14px',
            fontWeight: '500',
          },
        }}
      />

      {/* Full-height container that AnimatePresence children can fill */}
      <div className="h-full w-full overflow-hidden">
        <AnimatePresence mode="wait">
          {!user ? (
            <motion.div
              key="auth"
              className="absolute inset-0"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              <AuthPage />
            </motion.div>
          ) : (
            <motion.div
              key="app"
              className="absolute inset-0"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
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
            onAccept={() => { setActiveCall(incomingCall); setIncomingCall(null); }}
            onReject={() => {
              callsApi.signal({ toUserId: incomingCall.remoteUser.id, type: 'call-reject', convId: incomingCall.convId }).catch(() => {});
              setIncomingCall(null);
            }}
          />
        )}
      </AnimatePresence>

      {/* Active call modal */}
      <AnimatePresence>
        {activeCall && (
          <CallModal call={activeCall} onClose={() => setActiveCall(null)} onSignalRef={callSignalRef} />
        )}
      </AnimatePresence>
    </>
  );
}
