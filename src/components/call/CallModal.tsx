import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Phone, PhoneOff, Video, VideoOff, Mic, MicOff, Volume2 } from 'lucide-react';
import { callsApi } from '../../lib/api';
import { getPusher } from '../../lib/pusher';
import { useAppStore } from '../../store/useAppStore';
import toast from 'react-hot-toast';
import Avatar from '../layout/Avatar';

export type CallType = 'voice' | 'video';

export interface CallState {
  type: CallType;
  convId: string;
  remoteUser: { id: string; name: string; avatar?: string };
  direction: 'outgoing' | 'incoming';
  offer?: RTCSessionDescriptionInit;
}

interface Props {
  call: CallState;
  onClose: () => void;
}

const ICE_SERVERS = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export default function CallModal({ call, onClose }: Props) {
  const myUserId = useAppStore((s) => s.user?._id);
  const [status, setStatus] = useState<'ringing' | 'connecting' | 'connected' | 'ended'>(
    call.direction === 'outgoing' ? 'ringing' : 'connecting'
  );
  const [muted, setMuted]       = useState(false);
  const [camOff, setCamOff]     = useState(false);
  const [duration, setDuration] = useState(0);

  const pcRef        = useRef<RTCPeerConnection | null>(null);
  const localRef     = useRef<HTMLVideoElement>(null);
  const remoteRef    = useRef<HTMLVideoElement>(null);
  const localStream  = useRef<MediaStream | null>(null);
  const timerRef     = useRef<ReturnType<typeof setInterval> | null>(null);
  const channelRef   = useRef<ReturnType<typeof getPusher>['subscribe'] extends (...a: any[]) => infer R ? R : never | null>(null as any);

  const cleanup = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    localStream.current?.getTracks().forEach((t) => t.stop());
    pcRef.current?.close();
    if (channelRef.current && myUserId) {
      channelRef.current.unbind_all();
      getPusher().unsubscribe(`private-user-${myUserId}`);
    }
  }, [myUserId]);

  const endCall = useCallback(async (notify = true) => {
    setStatus('ended');
    cleanup();
    if (notify) {
      callsApi.signal({ toUserId: call.remoteUser.id, type: 'call-end', convId: call.convId }).catch(() => {});
    }
    setTimeout(onClose, 1200);
  }, [call, cleanup, onClose]);

  // ── WebRTC setup ────────────────────────────────────────────────────────────

  const createPC = useCallback(() => {
    const pc = new RTCPeerConnection(ICE_SERVERS);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        callsApi.signal({
          toUserId: call.remoteUser.id,
          type: 'ice-candidate',
          payload: e.candidate,
          convId: call.convId,
          callType: call.type,
        }).catch(() => {});
      }
    };

    pc.ontrack = (e) => {
      if (remoteRef.current) {
        remoteRef.current.srcObject = e.streams[0];
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        setStatus('connected');
        timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);
      }
      if (['disconnected', 'failed', 'closed'].includes(pc.connectionState)) {
        endCall(false);
      }
    };

    pcRef.current = pc;
    return pc;
  }, [call, endCall]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      // Get local media
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: call.type === 'video',
        });
        localStream.current = stream;
        if (localRef.current) localRef.current.srcObject = stream;

        const pc = createPC();
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        if (call.direction === 'outgoing') {
          // Create and send offer
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await callsApi.signal({
            toUserId: call.remoteUser.id,
            type: 'call-offer',
            payload: offer,
            convId: call.convId,
            callType: call.type,
          });
        } else if (call.offer) {
          // Received offer — set remote, create answer
          await pc.setRemoteDescription(call.offer);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await callsApi.signal({
            toUserId: call.remoteUser.id,
            type: 'answer',
            payload: answer,
            convId: call.convId,
            callType: call.type,
          });
          setStatus('connecting');
        }
      } catch (err) {
        toast.error('Could not access camera/microphone');
        endCall(true);
      }

      if (!mounted) return;

      // Listen for signaling on OUR own private channel
      if (myUserId) {
        const pusher = getPusher();
        const ch = pusher.subscribe(`private-user-${myUserId}`);
        channelRef.current = ch as any;
        ch.bind('call-signal', async (data: { from: { id: string }; type: string; payload: unknown }) => {
          if (data.from.id !== call.remoteUser.id) return;
          const pc = pcRef.current;
          if (!pc) return;

          if (data.type === 'answer' && data.payload) {
            await pc.setRemoteDescription(data.payload as RTCSessionDescriptionInit);
          } else if (data.type === 'ice-candidate' && data.payload) {
            await pc.addIceCandidate(data.payload as RTCIceCandidateInit).catch(() => {});
          } else if (data.type === 'call-end' || data.type === 'call-reject') {
            endCall(false);
          }
        });
      }
    }

    init();
    return () => {
      mounted = false;
      cleanup();
    };
  }, []);

  // Duration display
  const fmtDuration = (s: number) => {
    const m = Math.floor(s / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  };

  function toggleMute() {
    localStream.current?.getAudioTracks().forEach((t) => { t.enabled = muted; });
    setMuted((v) => !v);
  }

  function toggleCam() {
    localStream.current?.getVideoTracks().forEach((t) => { t.enabled = camOff; });
    setCamOff((v) => !v);
  }

  return (
    <AnimatePresence>
      <motion.div
        className="fixed inset-0 z-[200] flex items-center justify-center"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
      >
        {/* Backdrop */}
        <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" />

        <motion.div
          className="relative z-10 w-full max-w-sm mx-4"
          initial={{ scale: 0.9, y: 20 }}
          animate={{ scale: 1, y: 0 }}
          exit={{ scale: 0.9, y: 20 }}
        >
          {/* Video container (video call only) */}
          {call.type === 'video' && (
            <div className="relative rounded-3xl overflow-hidden bg-surface-900 aspect-[3/4] mb-4">
              <video ref={remoteRef} autoPlay playsInline className="w-full h-full object-cover" />
              <video
                ref={localRef}
                autoPlay playsInline muted
                className="absolute bottom-3 right-3 w-24 h-32 rounded-2xl object-cover border-2 border-white/20"
              />
              {status !== 'connected' && (
                <div className="absolute inset-0 flex items-center justify-center bg-surface-900/80">
                  <div className="text-center text-white">
                    <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="lg" />
                    <p className="mt-3 font-semibold text-lg">{call.remoteUser.name}</p>
                    <p className="text-sm text-white/60 mt-1 capitalize">{status}…</p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Voice call card */}
          {call.type === 'voice' && (
            <div className="glass-dark rounded-3xl p-8 text-center mb-4">
              <div className="mb-4">
                <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="lg" />
              </div>
              <p className="text-white font-bold text-xl mb-1">{call.remoteUser.name}</p>
              <p className="text-white/60 text-sm capitalize">
                {status === 'connected' ? fmtDuration(duration) : `${status}…`}
              </p>

              {/* Audio visualizer rings */}
              {status === 'connected' && (
                <div className="relative mx-auto w-24 h-24 mt-4">
                  <div className="absolute inset-0 rounded-full border-2 border-brand-500/30 animate-ping" />
                  <div className="absolute inset-2 rounded-full border-2 border-brand-500/20 animate-ping" style={{ animationDelay: '0.3s' }} />
                  <div className="absolute inset-4 rounded-full bg-brand-500/10" />
                  <Volume2 className="absolute inset-0 m-auto text-brand-400" size={28} />
                </div>
              )}
            </div>
          )}

          {/* Controls */}
          <div className="glass-dark rounded-3xl p-4">
            <div className="flex items-center justify-center gap-4">
              {/* Mute */}
              <button
                onClick={toggleMute}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                  muted ? 'bg-red-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                }`}
              >
                {muted ? <MicOff size={22} /> : <Mic size={22} />}
              </button>

              {/* End call */}
              <button
                onClick={() => endCall(true)}
                className="w-16 h-16 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all shadow-lg"
              >
                <PhoneOff size={26} />
              </button>

              {/* Cam toggle (video only) */}
              {call.type === 'video' ? (
                <button
                  onClick={toggleCam}
                  className={`w-14 h-14 rounded-full flex items-center justify-center transition-all ${
                    camOff ? 'bg-red-500 text-white' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {camOff ? <VideoOff size={22} /> : <Video size={22} />}
                </button>
              ) : (
                <div className="w-14 h-14" />
              )}
            </div>
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
