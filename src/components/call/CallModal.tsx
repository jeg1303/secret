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
  VolumeX,
  Monitor,
  MonitorOff,
  Minimize2,
  Maximize2,
  SwitchCamera,
  Wifi,
  WifiOff,
  ChevronDown,
} from 'lucide-react';
import { callsApi } from '../../lib/api';
import { useAppStore } from '../../store/useAppStore';
import {
  playCallConnectedSound,
  playCallEndSound,
  startDialTone,
  stopDialTone,
  unlockAudio,
} from '../../lib/notifications';
import toast from 'react-hot-toast';
import Avatar from '../layout/Avatar';
import NiroOrb from '../layout/NiroOrb';

export type CallType = 'voice' | 'video';

export interface CallState {
  type: CallType;
  convId: string;
  remoteUser: { id: string; name: string; avatar?: string };
  direction: 'outgoing' | 'incoming';
  offer?: RTCSessionDescriptionInit;
}

export interface CallSignal {
  type: string;
  payload: unknown;
}

interface Props {
  call: CallState;
  onClose: () => void;
  onSignalRef: React.MutableRefObject<((sig: CallSignal) => void) | null>;
}

function buildIceConfig(): RTCConfiguration {
  const iceServers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun3.l.google.com:19302' },
  ];
  const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  if (turnUrl) {
    iceServers.push({
      urls: turnUrl.split(',').map((u) => u.trim()).filter(Boolean),
      username: (import.meta.env.VITE_TURN_USERNAME as string | undefined) || undefined,
      credential: (import.meta.env.VITE_TURN_CREDENTIAL as string | undefined) || undefined,
    });
  }
  return { iceServers };
}

const ICE_SERVERS: RTCConfiguration = buildIceConfig();

const RING_TIMEOUT_MS = 45000;

type Status = 'ringing' | 'connecting' | 'connected' | 'reconnecting' | 'declined' | 'busy' | 'no-answer' | 'ended';

/**
 * Robust microphone + optional camera acquisition with graceful fallbacks.
 * Prevents OverconstrainedError / silent-mic bugs on Android & iOS browsers.
 */
async function acquireMedia(wantVideo: boolean, facingMode: 'user' | 'environment' = 'user', micDeviceId?: string): Promise<{ stream: MediaStream; audioOnlyFallback: boolean }> {
  const audioConstraints: MediaTrackConstraints = micDeviceId
    ? { deviceId: { exact: micDeviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    : { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

  // 1. Try full requested constraints
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: audioConstraints,
      video: wantVideo ? { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } } : false,
    });
    return { stream, audioOnlyFallback: false };
  } catch (err) {
    console.warn('Primary getUserMedia failed, retrying basic constraints:', err);
  }

  // 2. Fallback to bare { audio: true, video: wantVideo }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: true,
      video: wantVideo,
    });
    return { stream, audioOnlyFallback: false };
  } catch (err) {
    console.warn('Secondary getUserMedia failed:', err);
  }

  // 3. If video failed (no camera / denied), still allow audio-only call
  if (wantVideo) {
    const audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { stream: audioStream, audioOnlyFallback: true };
  }

  throw new Error('Microphone permission denied or unavailable');
}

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
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState<string>('');
  const [showMicPicker, setShowMicPicker] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [signalQuality, setSignalQuality] = useState<'good' | 'fair' | 'poor'>('good');
  const [rttMs, setRttMs] = useState<number | null>(null);
  const [floatingReactions, setFloatingReactions] = useState<{ id: number; emoji: string }[]>([]);
  const [captionsOn, setCaptionsOn] = useState(false);
  const [captionText, setCaptionText] = useState('');
  const recognitionRef = useRef<any>(null);

  function spawnReaction(emoji: string) {
    const id = Date.now() + Math.random();
    setFloatingReactions((prev) => [...prev, { id, emoji }]);
    navigator.vibrate?.(10);
    setTimeout(() => setFloatingReactions((prev) => prev.filter((r) => r.id !== id)), 1800);
    callsApi.signal({
      toUserId: call.remoteUser.id,
      type: 'call-reaction',
      payload: { emoji },
      convId: call.convId,
      callType: call.type,
    }).catch(() => {});
  }

  function toggleCaptions() {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast.error('Live captions require Chrome/Edge/Safari Speech API');
      return;
    }
    if (captionsOn) {
      recognitionRef.current?.stop?.();
      setCaptionsOn(false);
      setCaptionText('');
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = true;
    rec.onresult = (e: any) => {
      const last = e.results[e.results.length - 1];
      setCaptionText(last[0]?.transcript || '');
    };
    rec.start();
    recognitionRef.current = rec;
    setCaptionsOn(true);
  }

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
  const loggedRef = useRef(false);
  const durationRef = useRef(0);
  const meterRafRef = useRef<number | null>(null);
  const meterCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);

  // Lightweight live WebRTC signal quality check (RTT via pc.getStats)
  useEffect(() => {
    if (status !== 'connected') return;
    const id = setInterval(async () => {
      const pc = pcRef.current;
      if (!pc) return;
      try {
        const stats = await pc.getStats();
        let bestRtt: number | null = null;
        stats.forEach((report) => {
          if (report.type === 'candidate-pair' && report.state === 'succeeded' && typeof report.currentRoundTripTime === 'number') {
            bestRtt = Math.round(report.currentRoundTripTime * 1000);
          }
        });
        if (bestRtt !== null) {
          setRttMs(bestRtt);
          setSignalQuality(bestRtt < 150 ? 'good' : bestRtt < 350 ? 'fair' : 'poor');
        }
      } catch {}
    }, 4000);
    return () => clearInterval(id);
  }, [status]);

  // Start lightweight mic input level meter so user can visually verify their mic works
  const startMicMeter = useCallback((stream: MediaStream) => {
    try {
      const audioTracks = stream.getAudioTracks();
      if (!audioTracks.length) return;
      meterCtxRef.current?.close().catch(() => {});
      if (meterRafRef.current) cancelAnimationFrame(meterRafRef.current);

      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      meterCtxRef.current = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      let lastUpdate = 0;
      const tick = (now: number) => {
        if (endedRef.current) return;
        if (now - lastUpdate > 90) {
          lastUpdate = now;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i++) sum += data[i];
          const avg = sum / data.length;
          setMicLevel(Math.min(100, Math.round((avg / 60) * 100)));
        }
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {}
  }, []);

  const refreshMicDevices = useCallback(async () => {
    try {
      const list = await navigator.mediaDevices.enumerateDevices();
      const mics = list.filter((d) => d.kind === 'audioinput');
      setMicDevices(mics);
    } catch {}
  }, []);

  const attachRemoteStream = useCallback((stream: MediaStream) => {
    remoteStreamRef.current = stream;
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = stream;
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = 1;
      remoteAudioRef.current.play().then(() => {
        setAudioBlocked(false);
      }).catch(() => {
        // Mobile Safari/Chrome autoplay blocked — show tap-to-unmute pill
        setAudioBlocked(true);
      });
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = stream;
      remoteVideoRef.current.muted = true; // audio plays through persistent remoteAudioRef (never double-audio!)
      remoteVideoRef.current.play().catch(() => {});
    }
    if (stream.getVideoTracks().length > 0) {
      setHasRemoteVideo(true);
    }
  }, []);

  const enableBlockedAudio = useCallback(() => {
    unlockAudio();
    if (remoteAudioRef.current) {
      remoteAudioRef.current.muted = false;
      remoteAudioRef.current.volume = 1;
      remoteAudioRef.current.play().then(() => setAudioBlocked(false)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!minimized && call.type === 'video') {
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = screenStreamRef.current ?? localStreamRef.current;
      }
      if (remoteVideoRef.current && remoteStreamRef.current) {
        remoteVideoRef.current.srcObject = remoteStreamRef.current;
        remoteVideoRef.current.muted = true;
      }
    }
  }, [minimized, call.type]);

  const cleanup = useCallback(() => {
    stopDialTone();
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
    if (ringTimeoutRef.current) { clearTimeout(ringTimeoutRef.current); ringTimeoutRef.current = null; }
    if (meterRafRef.current) { cancelAnimationFrame(meterRafRef.current); meterRafRef.current = null; }
    meterCtxRef.current?.close().catch(() => {});
    meterCtxRef.current = null;
    recognitionRef.current?.stop?.();
    recognitionRef.current = null;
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

      // Persist call log & chat bubble ONCE per call (caller logs to avoid duplicates)
      if (!loggedRef.current && call.direction === 'outgoing') {
        loggedRef.current = true;
        const dbStatus = connectedOnceRef.current
          ? 'completed'
          : finalStatus === 'declined'
          ? 'declined'
          : finalStatus === 'busy'
          ? 'busy'
          : finalStatus === 'no-answer'
          ? 'missed'
          : 'cancelled';

        callsApi
          .saveLog({
            peerId: call.remoteUser.id,
            convId: call.convId,
            callType: call.type,
            status: dbStatus,
            duration: connectedOnceRef.current ? durationRef.current : 0,
          })
          .catch(() => {});
      }

      cleanup();
      if (notify) {
        callsApi.signal({
          toUserId: call.remoteUser.id,
          type: 'call-end',
          convId: call.convId,
          callType: call.type,
        }).catch(() => {});
      }
      setTimeout(onClose, 1200);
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
    unlockAudio();

    // 1. Register signal handler immediately before async media setup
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
      if (sig.type === 'call-reaction' && (sig.payload as any)?.emoji) {
        const em = String((sig.payload as any).emoji);
        const id = Date.now() + Math.random();
        setFloatingReactions((prev) => [...prev, { id, emoji: em }]);
        setTimeout(() => setFloatingReactions((prev) => prev.filter((r) => r.id !== id)), 1800);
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

    // 2. Outgoing dial tone + timeout
    if (call.direction === 'outgoing') {
      if (soundEnabled) startDialTone();
      ringTimeoutRef.current = setTimeout(() => {
        if (!connectedOnceRef.current && !endedRef.current) {
          toast(`${call.remoteUser.name} didn't answer`, { icon: '⏱️' });
          finishCall('no-answer', true);
        }
      }, RING_TIMEOUT_MS);
    }

    // 3. Acquire microphone/camera with robust fallback
    async function init() {
      try {
        const { stream, audioOnlyFallback } = await acquireMedia(call.type === 'video', 'user');
        if (!mounted || endedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (audioOnlyFallback) {
          setCamOff(true);
          toast('Camera unavailable — continuing with voice only', { icon: '🎙️' });
        }

        // Ensure audio track is explicitly enabled
        stream.getAudioTracks().forEach((t) => {
          t.enabled = true;
          t.onended = () => setMicError('Microphone disconnected');
        });
        const firstAudio = stream.getAudioTracks()[0];
        if (firstAudio?.getSettings().deviceId) {
          setSelectedMicId(firstAudio.getSettings().deviceId ?? '');
        }

        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        startMicMeter(stream);
        refreshMicDevices();

        const pc = createPC();
        stream.getTracks().forEach((t) => pc.addTrack(t, stream));

        if (call.direction === 'outgoing') {
          const offer = await pc.createOffer({
            offerToReceiveAudio: true,
            offerToReceiveVideo: call.type === 'video',
          });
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
        const msg = err instanceof Error ? err.message : 'Call failed to start';
        setMicError(msg.includes('Micro') ? 'Mic access blocked' : 'Call failed');
        toast.error(msg.includes('Micro') || msg.includes('Permission') ? 'Please allow microphone access in your browser/phone settings' : `Call error: ${msg}`);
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
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    if (!tracks.length) {
      toast.error('No active microphone found');
      return;
    }
    const nextMuted = !muted;
    tracks.forEach((t) => { t.enabled = !nextMuted; });
    setMuted(nextMuted);
    if (nextMuted) setMicLevel(0);
  }

  async function selectMicrophone(deviceId: string) {
    setShowMicPicker(false);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      const newTrack = s.getAudioTracks()[0];
      if (!newTrack) return;
      newTrack.enabled = !muted;

      const oldTrack = localStreamRef.current?.getAudioTracks()[0];
      if (oldTrack) {
        localStreamRef.current?.removeTrack(oldTrack);
        oldTrack.stop();
      }
      localStreamRef.current?.addTrack(newTrack);

      const audioSender = pcRef.current?.getSenders().find((snd) => snd.track?.kind === 'audio');
      if (audioSender) await audioSender.replaceTrack(newTrack);

      setSelectedMicId(deviceId);
      setMicError(null);
      if (localStreamRef.current) startMicMeter(localStreamRef.current);
      toast.success('Microphone switched');
    } catch {
      toast.error('Could not switch microphone');
    }
  }

  function toggleCam() {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (!tracks.length) return;
    const nextOff = !camOff;
    tracks.forEach((t) => { t.enabled = !nextOff; });
    setCamOff(nextOff);
  }

  async function stopScreenShare() {
    screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    screenStreamRef.current = null;
    setSharingScreen(false);
    const camTrack = localStreamRef.current?.getVideoTracks()[0];
    const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender && camTrack) await sender.replaceTrack(camTrack).catch(() => {});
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
      if (sender) await sender.replaceTrack(screenTrack);
      if (localVideoRef.current) localVideoRef.current.srcObject = display;
      setSharingScreen(true);
      screenTrack.onended = () => { stopScreenShare(); };
    } catch {}
  }

  async function switchCamera() {
    if (call.type !== 'video' || sharingScreen) return;
    const nextMode = facingMode === 'user' ? 'environment' : 'user';
    try {
      const newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: nextMode } });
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
      {/* Persistent audio element — plays remote audio cleanly for BOTH voice & video calls */}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />

      <AnimatePresence mode="wait">
        {minimized ? (
          <motion.div
            key="mini-call"
            drag
            dragMomentum={false}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed bottom-20 md:bottom-5 right-4 z-[250] glass-strong rounded-2xl px-3.5 py-2.5 flex items-center gap-2.5 cursor-grab active:cursor-grabbing"
          >
            <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="xs" />
            <div className="min-w-0 pr-1">
              <p className="text-xs font-semibold text-white truncate max-w-[100px]">{call.remoteUser.name}</p>
              <p className="text-[10px] text-emerald-400 font-mono">{statusLabel[status]}</p>
            </div>
            <button
              onClick={toggleMute}
              className={`w-8 h-8 rounded-full flex items-center justify-center ${
                muted ? 'bg-red-500 text-white' : 'bg-white/10 text-white'
              }`}
            >
              {muted ? <MicOff size={14} /> : <Mic size={14} />}
            </button>
            <button
              onClick={() => setMinimized(false)}
              className="w-8 h-8 rounded-full bg-white/10 text-white flex items-center justify-center"
            >
              <Maximize2 size={14} />
            </button>
            <button
              onClick={() => finishCall('ended', true)}
              className="w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center"
            >
              <PhoneOff size={14} />
            </button>
          </motion.div>
        ) : (
          <motion.div
            key="full-call"
            className="keep-dark fixed inset-0 z-[200] flex flex-col items-center justify-center bg-black/95 sm:bg-black/85 sm:p-4"
            style={{
              paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
              paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
            }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <motion.div
              className={`relative z-10 w-full h-full sm:h-auto flex flex-col justify-between sm:justify-center px-3 sm:px-0 ${
                call.type === 'video' && expanded ? 'sm:max-w-3xl' : 'sm:max-w-sm'
              }`}
              initial={{ scale: 0.96, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, y: 12 }}
            >
              {/* Top utility bar */}
              <div className="flex items-center justify-between mb-2 sm:mb-3 px-1 flex-shrink-0">
                <div className="flex items-center gap-2 glass-pill px-3 py-1.5 rounded-full">
                  {status === 'reconnecting' ? (
                    <WifiOff size={12} className="text-amber-400" />
                  ) : (
                    <Wifi
                      size={12}
                      className={
                        status !== 'connected'
                          ? 'text-brand-400'
                          : signalQuality === 'good'
                          ? 'text-emerald-400'
                          : signalQuality === 'fair'
                          ? 'text-amber-400'
                          : 'text-red-400'
                      }
                    />
                  )}
                  <span className="text-[11px] font-semibold text-white uppercase tracking-wide">
                    {call.type === 'video' ? 'Video' : 'Voice'}
                  </span>
                  {status === 'connected' && (
                    <span className="text-[11px] font-mono text-emerald-300 pl-1.5 border-l border-white/15">
                      {fmtDuration(duration)}{rttMs !== null ? ` • ${rttMs}ms` : ''}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {call.type === 'video' && (
                    <button
                      onClick={() => setExpanded((v) => !v)}
                      className="hidden sm:flex w-8 h-8 rounded-full glass-pill text-white/80 hover:text-white items-center justify-center"
                    >
                      {expanded ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
                    </button>
                  )}
                  <button
                    onClick={() => setMinimized(true)}
                    className="px-3 h-8 rounded-full glass-pill text-[11px] font-medium text-white/85 flex items-center gap-1.5"
                  >
                    <Minimize2 size={13} /> Hide
                  </button>
                </div>
              </div>

              {/* Audio autoplay blocked banner */}
              {audioBlocked && (
                <button
                  onClick={enableBlockedAudio}
                  className="mb-2 w-full py-2.5 px-4 rounded-2xl bg-amber-500 text-black font-semibold text-xs flex items-center justify-center gap-2 flex-shrink-0"
                >
                  <VolumeX size={15} /> Tap to enable call audio
                </button>
              )}

              {/* VIDEO SURFACE */}
              {call.type === 'video' ? (
                <div
                  className={`relative rounded-3xl overflow-hidden bg-[#0a0a0e] border border-white/10 mb-3 flex-1 sm:flex-initial min-h-[260px] ${
                    expanded ? 'sm:aspect-video' : 'sm:aspect-[3/4]'
                  }`}
                >
                  <video ref={remoteVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" />

                  {(status !== 'connected' || !hasRemoteVideo) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/85">
                      <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="xl" />
                      <p className="font-bold text-xl text-white mt-4">{call.remoteUser.name}</p>
                      <p className="text-sm text-white/60 mt-1">{statusLabel[status]}</p>
                    </div>
                  )}

                  {status === 'connected' && (
                    <div className="absolute top-3 left-3 glass-pill rounded-full px-3 py-1 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="text-xs font-medium text-white">{call.remoteUser.name}</span>
                    </div>
                  )}

                  <div className="absolute bottom-3 right-3 w-24 h-32 rounded-2xl overflow-hidden border border-white/25 bg-[#09090c]">
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${sharingScreen ? '' : '-scale-x-100'} ${camOff && !sharingScreen ? 'opacity-0' : 'opacity-100'}`}
                    />
                    {camOff && !sharingScreen && (
                      <div className="absolute inset-0 flex flex-col items-center justify-center text-white/55">
                        <VideoOff size={18} />
                        <span className="text-[10px] mt-1">Off</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* VOICE SURFACE (iridescent glass orb matching Screen 2 mockup!) */
                <div className="glass-strong rounded-[34px] p-8 text-center mb-3 flex-1 sm:flex-initial flex flex-col items-center justify-center relative overflow-hidden">
                  <div
                    className="pointer-events-none absolute inset-0 opacity-45"
                    style={{
                      background:
                        'radial-gradient(ellipse 80% 55% at 50% 45%, rgba(167,139,250,0.55), rgba(56,189,248,0.22) 48%, transparent 78%)',
                    }}
                  />
                  <p className={`relative text-sm mb-2 font-semibold italic ${status === 'connected' ? 'text-cyan-300' : 'text-white/75'}`}>
                    {statusLabel[status]}
                  </p>

                  <div className="relative my-3">
                    <NiroOrb size={186} active={status === 'connected' || status === 'ringing'} />
                    <div className="absolute -bottom-1 right-3 ring-2 ring-white/40 rounded-full">
                      <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="sm" />
                    </div>
                  </div>

                  <p className="relative text-white font-bold text-2xl tracking-tight mt-2">{call.remoteUser.name}</p>

                  {/* Live animated waveform bar reflecting mic level */}
                  <div className="relative mt-5 flex items-center justify-center gap-1 h-7">
                    {[0.4, 0.7, 1, 0.8, 0.55, 0.9, 0.45].map((mult, idx) => (
                      <span
                        key={idx}
                        className={`w-1 rounded-full transition-all duration-100 ${muted ? 'bg-red-400/50' : 'bg-gradient-to-t from-cyan-300 to-violet-300'}`}
                        style={{
                          height: muted ? '5px' : `${Math.max(6, Math.min(28, (micLevel * 0.28 + 8) * mult))}px`,
                        }}
                      />
                    ))}
                  </div>
                  <p className="relative text-[10px] text-white/45 mt-1.5 flex items-center gap-1">
                    {muted ? <MicOff size={10} className="text-red-400" /> : <Mic size={10} className="text-cyan-300" />}
                    {muted ? 'Mic muted' : micError ? micError : 'Voice active'}
                  </p>
                </div>
              )}

              {/* Mic selector dropdown (when multiple mics exist) */}
              <AnimatePresence>
                {showMicPicker && micDevices.length > 0 && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 8 }}
                    className="mb-2 glass-strong rounded-2xl p-2 space-y-1 flex-shrink-0"
                  >
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-white/40 px-2 py-1">Select Microphone</div>
                    {micDevices.map((d, i) => (
                      <button
                        key={d.deviceId || i}
                        onClick={() => selectMicrophone(d.deviceId)}
                        className={`w-full text-left px-3 py-2 rounded-xl text-xs truncate transition-colors ${
                          d.deviceId === selectedMicId
                            ? 'bg-brand-500/25 text-white font-semibold'
                            : 'text-white/75 hover:bg-white/10'
                        }`}
                      >
                        {d.label || `Microphone ${i + 1}`}
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Floating in-call emoji reactions */}
              <div className="pointer-events-none fixed inset-x-0 bottom-28 flex justify-center gap-3 z-[210]">
                <AnimatePresence>
                  {floatingReactions.map((r) => (
                    <motion.span
                      key={r.id}
                      initial={{ y: 20, opacity: 1, scale: 0.7 }}
                      animate={{ y: -140, opacity: 0, scale: 1.5 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 1.6 }}
                      className="text-4xl"
                    >
                      {r.emoji}
                    </motion.span>
                  ))}
                </AnimatePresence>
              </div>

              {/* Live Captions bar */}
              {captionsOn && captionText && (
                <div className="mb-2 px-4 py-2 rounded-2xl bg-black/70 border border-white/15 text-xs text-white text-center flex-shrink-0">
                  {captionText}
                </div>
              )}

              {/* Quick in-call reactions & live captions toggle */}
              {status === 'connected' && (
                <div className="flex items-center justify-center gap-1.5 mb-2 flex-shrink-0">
                  {['❤️', '😂', '🔥', '👏'].map((em) => (
                    <button
                      key={em}
                      onClick={() => spawnReaction(em)}
                      className="w-9 h-9 rounded-full glass-pill text-base hover:scale-110 active:scale-90 transition-transform"
                    >
                      {em}
                    </button>
                  ))}
                  <button
                    onClick={toggleCaptions}
                    className={`px-3 h-9 rounded-full glass-pill text-[11px] font-semibold ${captionsOn ? 'text-cyan-300 border-cyan-400/50' : 'text-white/75'}`}
                  >
                    CC
                  </button>
                </div>
              )}

              {/* Controls bar */}
              <div className="glass-strong rounded-3xl p-3 flex-shrink-0">
                <div className="flex items-center justify-center gap-2.5 sm:gap-3">
                  {/* Mute + tiny mic picker chevron */}
                  <div className="flex items-center">
                    <button
                      onClick={toggleMute}
                      title={muted ? 'Unmute microphone' : 'Mute microphone'}
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors border ${
                        muted
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                      }`}
                    >
                      {muted ? <MicOff size={20} /> : <Mic size={20} />}
                    </button>
                    {micDevices.length > 1 && (
                      <button
                        onClick={() => setShowMicPicker((v) => !v)}
                        title="Switch microphone"
                        className="ml-1 w-7 h-12 rounded-xl bg-white/5 hover:bg-white/15 text-white/70 flex items-center justify-center"
                      >
                        <ChevronDown size={14} />
                      </button>
                    )}
                  </div>

                  {call.type === 'video' && (
                    <button
                      onClick={toggleCam}
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center transition-colors border ${
                        camOff
                          ? 'bg-red-600 border-red-500 text-white'
                          : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                      }`}
                    >
                      {camOff ? <VideoOff size={20} /> : <Video size={20} />}
                    </button>
                  )}

                  {/* End call */}
                  <button
                    onClick={() => finishCall('ended', true)}
                    className="w-16 h-12 rounded-2xl bg-red-600 hover:bg-red-700 text-white flex items-center justify-center transition-colors"
                  >
                    <PhoneOff size={22} />
                  </button>

                  {call.type === 'video' && (
                    <>
                      <button
                        onClick={toggleScreenShare}
                        className={`hidden sm:flex w-12 h-12 rounded-2xl items-center justify-center transition-colors border ${
                          sharingScreen
                            ? 'bg-brand-600 border-brand-400 text-white'
                            : 'bg-white/10 border-white/15 text-white hover:bg-white/20'
                        }`}
                      >
                        {sharingScreen ? <MonitorOff size={20} /> : <Monitor size={20} />}
                      </button>
                      <button
                        onClick={switchCamera}
                        className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 text-white hover:bg-white/20 flex items-center justify-center"
                      >
                        <SwitchCamera size={20} />
                      </button>
                    </>
                  )}

                  {call.type === 'voice' && (
                    <button
                      onClick={() => setMinimized(true)}
                      className="w-12 h-12 rounded-2xl bg-white/10 border border-white/15 text-white hover:bg-white/20 flex items-center justify-center"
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
