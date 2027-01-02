import React, { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  Mic,
  MicOff,
  Volume2,
  Monitor,
  MonitorOff,
  Minimize2,
  Maximize2,
  SwitchCamera,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { callsApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import {
  playCallConnectedSound,
  playCallEndSound,
  startDialTone,
  stopDialTone,
} from '../../lib/notifications';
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

/** Signals forwarded from App.tsx → CallModal via the onSignalRef callback */
export interface CallSignal {
  type: string;
  payload: unknown;
}

interface Props {
  call: CallState;
  onClose: () => void;
  onSignalRef: React.MutableRefObject<((sig: CallSignal) => void) | null>;
}

const ICE_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ],
};

const RING_TIMEOUT_MS = 45000;

type Status = 'ringing' | 'connecting' | 'connected' | 'reconnecting' | 'declined' | 'busy' | 'no-answer' | 'ended';

export default function CallModal({ call, onClose, onSignalRef }: Props) {
  const soundEnabled = useAppStore((s) => s.soundEnabled);
  const [status, setStatus] = useState<Status>(
    call.direction === 'outgoing' ? 'ringing' : 'connecting'
  );
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [sharingScreen, setSharingScreen] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [duration, setDuration] = useState(0);
  const [hasRemoteVideo, setHasRemoteVideo] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const screenStreamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const ringTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const endedRef = useRef(false);
  const connectedOnceRef = useRef(false);

  const attachRemoteStream = useCallback((stream: MediaStream) => {
    remoteStreamRef.current = stream;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.play().catch(() => {});
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.play().catch(() => {});
    }
    if (stream.getVideoTracks().length > 0) {
      setHasRemoteVideo(true);
    }
  }, []);

  // Re-attach streams whenever video elements mount/remount (e.g. un-minimizing)
  useEffect(() => {
    if (!minimized && call.type === 'video') {
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = screenStreamRef.current ?? localStreamRef.current;
      }
      if (remoteVideoRef.current && remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
      }
    }
  }, [minimized, call.type]);

  const cleanup = useCallback(() => {
    stopDialTone();
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (ringTimeoutRef.current) { clearTimeout(ringTimeoutRef.current); ringTimeoutRef.current = null; }
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    pcRef.current?.close();
    pcRef.current = null;
    onSignalRef.current = null;
  }, [onSignalRef]);

  const finishCall = useCallback(
    (finalStatus: Status, notify = true) => {
      if (endedRef.current) return;
      endedRef.current = true;
      setStatus(finalStatus);
      if (soundEnabled) playCallEndSound();
      cleanup();
      if (notify) {
        callsApi.signal({
          toUserId: call.remoteUser.id,
          type: 'call-end',
          convId: call.convId,
          callType: call.type,
        }).catch(() => {});
      }
      setTimeout(onClose, 1300);
    },
    [call, cleanup, onClose, soundEnabled]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const queued = pendingIceRef.current.splice(0);
    for (const candidate of queued) {
      await pc.addIceCandidate(candidate).catch(() => {});
    }
  }, []);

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
      const stream = e.streams[0] ?? new MediaStream([e.track]);
      attachRemoteStream(stream);
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        stopDialTone();
        if (ringTimeoutRef.current) {
          clearTimeout(ringTimeoutRef.current);
          ringTimeoutRef.current = null;
        }
        setStatus('connected');
        if (!connectedOnceRef.current) {
          connectedOnceRef.current = true;
          if (soundEnabled) playCallConnectedSound();
        }
        if (!timerRef.current) {
          timerRef.current = setInterval(() => setDuration((d) => d + 1), 1000);
        }
      } else if (pc.connectionState === 'disconnected') {
        setStatus('reconnecting');
      } else if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        finishCall('ended', false);
      }
    };

    pcRef.current = pc;
    return pc;
  }, [attachRemoteStream, call, finishCall, soundEnabled]);

  useEffect(() => {
    let mounted = true;
    endedRef.current = false;

    // 1. Register signal handler IMMEDIATELY so early ICE / reject / end signals are never dropped
    onSignalRef.current = async (sig: CallSignal) => {
      if (endedRef.current) return;
      if (sig.type === 'call-reject') {
        toast(`${call.remoteUser.name} declined the call`, { icon: '📵' });
        finishCall('declined', false);
        return;
      }
      if (sig.type === 'call-busy') {
        toast(`${call.remoteUser.name} is on another call`, { icon: '📞' });
        finishCall('busy', false);
        return;
      }
      if (sig.type === 'call-end') {
        finishCall('ended', false);
        return;
      }

      const pc = pcRef.current;
      if (sig.type === 'ice-candidate' && sig.payload) {
        const cand = sig.payload as RTCIceCandidateInit;
        if (pc && pc.remoteDescription) {
          await pc.addIceCandidate(cand).catch(() => {});
        } else {
          pendingIceRef.current.push(cand);
        }
        return;
      }
      if (sig.type === 'answer' && sig.payload && pc) {
        stopDialTone();
        setStatus('connecting');
        await pc.setRemoteDescription(sig.payload as RTCSessionDescriptionInit).catch(() => {});
        await flushPendingIce(pc);
      }
    };

    // 2. Start outgoing dial tone + no-answer timeout
    if (call.direction === 'outgoing') {
      if (soundEnabled) startDialTone();
      ringTimeoutRef.current = setTimeout(() => {
        if (!connectedOnceRef.current && !endedRef.current) {
          toast(`${call.remoteUser.name} didn't answer`, { icon: '⏱️' });
          finishCall('no-answer', true);
        }
      }, RING_TIMEOUT_MS);
    }

    // 3. Acquire media & start WebRTC handshake
    async function init() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: call.type === 'video' ? { facingMode: 'user' } : false,
        });
        if (!mounted || endedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;

        const pc = createPC();
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        if (call.direction === 'outgoing') {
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
          await pc.setRemoteDescription(call.offer);
          await flushPendingIce(pc);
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
        console.error('Call init error:', err);
        toast.error('Could not access microphone/camera. Please check browser permissions.');
        if (mounted) finishCall('ended', true);
      }
    }

    init();
    return () => {
      mounted = false;
      cleanup();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fmtDuration = (s: number) => {
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60).toString().padStart(2, '0');
    const sec = (s % 60).toString().padStart(2, '0');
    return h > 0 ? `${h}:${m}:${sec}` : `${m}:${sec}`;
  };

  function toggleMute() {
    const nextMuted = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = !nextMuted; });
    setMuted(nextMuted);
  }

  function toggleCam() {
    const nextOff = !camOff;
    localStreamRef.current?.getVideoTracks().forEach((t) => { t.enabled = !nextOff; });
    setCamOff(nextOff);
  }

  async function stopScreenShare() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setSharingScreen(false);
    const camTrack = localStreamRef.current?.getVideoTracks()[0];
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender && camTrack) {
      await sender.replaceTrack(camTrack).catch(() => {});
    }
    if (localVideoRef.current && localStreamRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current;
    }
  }

  async function toggleScreenShare() {
    if (call.type !== 'video') return;
    if (sharingScreen) {
      await stopScreenShare();
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = display.getVideoTracks()[0];
      if (!screenTrack) return;
      screenStreamRef.current = display;
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(screenTrack);
      }
      if (localVideoRef.current) localVideoRef.current.srcObject = display;
      setSharingScreen(true);
      screenTrack.onended = () => { stopScreenShare(); };
    } catch {
      // User cancelled screen picker
    }
  }

  async function switchCamera() {
    if (call.type !== 'video' || sharingScreen) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode },
      });
      const newTrack = newStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldTrack = localStreamRef.current?.getVideoTracks()[0];
      if (oldTrack) {
        localStreamRef.current?.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current?.addTrack(newTrack);
      newTrack.enabled = !camOff;
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) await sender.replaceTrack(newTrack);
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setFacingMode(nextMode);
    } catch {
      toast.error('No secondary camera available');
    }
  }

  const statusLabel: Record<Status, string> = {
    ringing: 'Ringing…',
    connecting: 'Connecting…',
    connected: fmtDuration(duration),
    reconnecting: 'Reconnecting…',
    declined: 'Call declined',
    busy: 'User busy',
    'no-answer': 'No answer',
    ended: 'Call ended',
  };

  return (
    <>
      {/* Persistent audio element so VOICE calls always play remote audio! */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence mode="wait">
        {minimized ? (
          <motion.div
            key="mini-call"
            drag
            dragMomentum={false}
            initial={{ opacity: 0, scale: 0.85, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            className="fixed bottom-5 right-5 z-[250] glass-strong rounded-2xl px-4 py-3 flex items-center gap-3 cursor-grab active:cursor-grabbing shadow-2xl"
          >
            <div className="relative">
              <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="sm" />
              {status === 'connected' && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-400 border-2 border-[#080d1a] animate-pulse" />
              )}
            </div>
            <div className="min-w-0 pr-1">
              <p className="text-xs font-semibold text-white truncate max-w-[120px]">{call.remoteUser.name}</p>
              <p className="text-[11px] text-emerald-400 font-mono">{statusLabel[status]}</p>
            </div>
            <button
              onClick={toggleMute}
              title={muted ? 'Unmute' : 'Mute'}
              className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                muted ? 'bg-red-500/90 text-white' : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              {muted ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
            <button
              onClick={() => setMinimized(false)}
              title="Expand call"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-all"
            >
              <Maximize2 size={14} />
            </button>
            <button
              onClick={() => finishCall('ended', true)}
              title="End call"
              className="w-8 h-8 rounded-full bg-red-500 hover:bg-red-600 text-white flex items-center justify-center transition-all"
            >
              <PhoneOff size={14} />
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="full-call"
            className="fixed inset-0 z-[200] flex items-center justify-center p-4"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            {/* Frosted backdrop */}
            <div className="absolute inset-0 bg-[#040712]/70 backdrop-blur-xl" />

            {/* Ambient glow behind call card */}
            <div
              className="pointer-events-none absolute w-[480px] h-[480px] rounded-full opacity-35"
              style={{
                background: status === 'connected'
                  ? 'radial-gradient(circle, rgba(16,185,129,0.45), rgba(99,102,241,0.2) 55%, transparent 75%)'
                  : 'radial-gradient(circle, rgba(99,102,241,0.55), rgba(139,92,246,0.25) 55%, transparent 75%)',
                filter: 'blur(70px)',
              }}
            />

            <motion.div
              className={`relative z-10 w-full transition-all duration-300 ${
                call.type === 'video' && expanded ? 'max-w-3xl' : 'max-w-sm'
              }`}
              initial={{ scale: 0.92, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.92, y: 20 }}
            >
              {/* Top utility bar */}
              <div className="flex items-center justify-between mb-3 px-1">
                <div className="flex items-center gap-2 glass-pill px-3 py-1.5 rounded-full">
                  {status === 'reconnecting' ? (
                    <WifiOff size={12} className="text-amber-400 animate-pulse" />
                  ) : (
                    <Wifi size={12} className={status === 'connected' ? 'text-emerald-400' : 'text-brand-300'} />
                  )}
                  <span className="text-[11px] font-semibold text-white/90 tracking-wide uppercase">
                    {call.type === 'video' ? 'HD Video' : 'Voice Call'}
                  </span>
                  {status === 'connected' && (
                    <span className="text-[11px] font-mono text-emerald-300 pl-1 border-l border-white/15">
                      {fmtDuration(duration)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {call.type === 'video' && (
                    <button
                      onClick={() => setExpanded((v) => !v)}
                      title={expanded ? 'Compact view' : 'Expand view'}
                      className="w-8 h-8 rounded-full glass-pill text-white/80 hover:text-white flex items-center justify-center transition-all"
                    >
                      {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                  )}
                  <button
                    onClick={() => setMinimized(true)}
                    title="Minimize & keep chatting"
                    className="px-3 h-8 rounded-full glass-pill text-[11px] font-medium text-white/80 hover:text-white flex items-center gap-1.5 transition-all"
                  >
                    <Minimize2 size={13} /> Hide
                  </button>
                </div>
              </div>

              {/* VIDEO CALL SURFACE */}
              {call.type === 'video' ? (
                <div
                  className={`relative rounded-3xl overflow-hidden glass-strong mb-4 ${
                    expanded ? 'aspect-video' : 'aspect-[3/4]'
                  }`}
                >
                  <video ref={remoteVideoRef} autoPlay playsInline className="w-full h-full object-cover" />

                  {/* Caller overlay while connecting or no remote video */}
                  {(status !== 'connected' || !hasRemoteVideo) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#060a18]/75 backdrop-blur-md">
                      <div className="relative mb-5">
                        {status !== 'ended' && (
                          <div className="absolute -inset-3 rounded-full border border-brand-400/40 animate-ping" />
                        )}
                        <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="xl" />
                      </div>
                      <p className="font-bold text-xl text-white">{call.remoteUser.name}</p>
                      <p className="text-sm text-white/65 mt-1">{statusLabel[status]}</p>
                    </div>
                  )}

                  {/* Remote name watermark when connected */}
                  {status === 'connected' && (
                    <div className="absolute top-3 left-3 glass-pill rounded-full px-3 py-1 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span className="text-xs font-medium text-white">{call.remoteUser.name}</span>
                    </div>
                  )}

                  {/* Local PiP preview */}
                  <div className="absolute bottom-3 right-3 w-24 sm:w-28 h-32 sm:h-36 rounded-2xl overflow-hidden border border-white/25 shadow-2xl bg-[#090d1f]">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${sharingScreen ? '' : '-scale-x-100'} ${camOff && !sharingScreen ? 'opacity-0' : 'opacity-100'}`}
                    />
                    {camOff && !sharingScreen && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-white/60">
                        <VideoOff size={18} />
                        <span className="text-[10px] mt-1">Camera off</span>
                      </div>
                    )}
                    {sharingScreen && (
                      <div className="absolute bottom-1 left-1 right-1 text-center text-[9px] font-semibold bg-brand-500/80 text-white rounded-md py-0.5">
                        Sharing
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* VOICE CALL SURFACE */
                <div className="glass-strong rounded-3xl p-8 text-center mb-4 relative overflow-hidden">
                  <div className="relative mx-auto w-28 h-28 flex items-center justify-center mb-5">
                    {(status === 'ringing' || status === 'connected') && (
                      <>
                        <div
                          className={`absolute inset-0 rounded-full border ${
                            status === 'connected' ? 'border-emerald-400/35' : 'border-brand-400/40'
                          } animate-ping`}
                          style={{ animationDuration: '2.2s' }}
                        />
                        <div
                          className={`absolute -inset-3 rounded-full border ${
                            status === 'connected' ? 'border-emerald-400/20' : 'border-brand-400/20'
                          } animate-ping`}
                          style={{ animationDuration: '2.2s', animationDelay: '0.6s' }}
                        />
                      </>
                    )}
                    <div className="relative z-10 p-1 rounded-full bg-white/10 border border-white/20 shadow-xl">
                      <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="xl" />
                    </div>
                  </div>

                  <p className="text-white font-bold text-xl tracking-tight">{call.remoteUser.name}</p>
                  <p className={`text-sm mt-1 font-medium ${status === 'connected' ? 'text-emerald-300 font-mono' : 'text-white/60'}`}>
                    {statusLabel[status]}
                  </p>

                  {status === 'connected' && (
                    <div className="mt-5 flex items-center justify-center gap-1 h-6">
                      {[0, 0.15, 0.3, 0.1, 0.25, 0.05, 0.2].map((d, i) => (
                        <span
                          key={i}
                          className="w-1 rounded-full bg-gradient-to-t from-brand-500 to-emerald-400 animate-pulse"
                          style={{
                            height: `${10 + ((i * 7) % 14)}px`,
                            animationDelay: `${d}s`,
                            animationDuration: '0.9s',
                          }}
                        />
                      ))}
                      <Volume2 size={14} className="text-emerald-300 ml-2" />
                    </div>
                  )}
                </div>
              )}

              {/* Controls bar */}
              <div className="glass-strong rounded-3xl p-3.5">
                <div className="flex items-center justify-center gap-3">
                  {/* Mute */}
                  <button
                    onClick={toggleMute}
                    title={muted ? 'Unmute microphone' : 'Mute microphone'}
                    className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all border ${
                      muted
                        ? 'bg-red-500/90 border-red-400/50 text-white shadow-lg shadow-red-500/30'
                        : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                    }`}
                  >
                    {muted ? <MicOff size={20} /> : <Mic size={20} />}
                  </button>

                  {/* Camera toggle (video) */}
                  {call.type === 'video' && (
                    <button
                      onClick={toggleCam}
                      title={camOff ? 'Turn camera on' : 'Turn camera off'}
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all border ${
                        camOff
                          ? 'bg-red-500/90 border-red-400/50 text-white shadow-lg shadow-red-500/30'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                      }`}
                    >
                      {camOff ? <VideoOff size={20} /> : <Video size={20} />}
                    </button>
                  )}

                  {/* End call */}
                  <button
                    onClick={() => finishCall('ended', true)}
                    title="End call"
                    className="w-16 h-12 rounded-2xl bg-gradient-to-br from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white flex items-center justify-center transition-all shadow-xl shadow-red-500/35 border border-white/20"
                  >
                    <PhoneOff size={22} />
                  </button>

                  {/* Screen share (video) */}
                  {call.type === 'video' && (
                    <button
                      onClick={toggleScreenShare}
                      title={sharingScreen ? 'Stop sharing screen' : 'Share screen'}
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-all border ${
                        sharingScreen
                          ? 'bg-brand-500/90 border-brand-300/50 text-white shadow-lg shadow-brand-500/35'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                      }`}
                    >
                      {sharingScreen ? <MonitorOff size={20} /> : <Monitor size={20} />}
                    </button>
                  )}

                  {/* Switch camera (video) */}
                  {call.type === 'video' && (
                    <button
                      onClick={switchCamera}
                      title="Switch camera"
                      className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 text-white hover:bg-white/20 flex items-center justify-center transition-all"
                    >
                      <SwitchCamera size={20} />
                    </button>
                  )}

                  {/* Placeholder spacer for voice symmetry */}
                  {call.type === 'voice' && (
                    <button
                      onClick={() => setMinimized(true)}
                      title="Minimize call"
                      className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 text-white hover:bg-white/20 flex items-center justify-center transition-all"
                    >
                      <Phone size={18} />
                    </button>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
