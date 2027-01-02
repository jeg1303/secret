import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Phone, PhoneOff, Video, Volume2, VolumeX } from 'lucide-react';
import Avatar from '../layout/Avatar';
import { useAppStore } from '../../store/useAppStore';
import { startRingtone, stopRingtone } from '../../lib/notifications';
import type { CallState } from './CallModal';

interface Props {
  call: CallState;
  onAccept: () => void;
  onReject: () => void;
}

export default function IncomingCall({ call, onAccept, onReject }: Props) {
  const soundEnabled = useAppStore((s) => s.soundEnabled);
  const [ringerMuted, setRingerMuted] = useState(false);

  useEffect(() => {
    if (soundEnabled && !ringerMuted) {
      startRingtone();
    } else {
      stopRingtone();
    }
    return () => {
      stopRingtone();
    };
  }, [soundEnabled, ringerMuted]);

  return (
    <motion.div
      className="keep-dark fixed top-4 right-4 left-4 sm:left-auto z-[300] glass-strong rounded-3xl p-5 sm:w-80 shadow-2xl overflow-hidden"
      initial={{ y: -40, opacity: 0, scale: 0.94 }}
      animate={{ y: 0, opacity: 1, scale: 1 }}
      exit={{ y: -40, opacity: 0, scale: 0.94 }}
      transition={{ type: 'spring', stiffness: 320, damping: 26 }}
    >
      {/* Subtle animated emerald shimmer */}
      <div
        className="pointer-events-none absolute -top-12 -right-12 w-36 h-36 rounded-full opacity-35"
        style={{
          background: 'radial-gradient(circle, rgba(16,185,129,0.7), transparent 70%)',
          filter: 'blur(26px)',
        }}
      />

      <div className="relative flex items-center gap-3.5 mb-5">
        <div className="relative flex-shrink-0">
          <span className="absolute -inset-1.5 rounded-full border-2 border-emerald-400/50 animate-ping" />
          <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="md" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-white font-bold text-sm truncate">{call.remoteUser.name}</p>
          <p className="text-emerald-300 text-xs flex items-center gap-1.5 mt-0.5 font-medium">
            {call.type === 'video' ? <Video size={13} /> : <Phone size={13} />}
            Incoming {call.type} call…
          </p>
        </div>
        <button
          onClick={() => setRingerMuted((v) => !v)}
          title={ringerMuted ? 'Unmute ringtone' : 'Silence ringtone'}
          className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-white/75 flex items-center justify-center transition-colors flex-shrink-0"
        >
          {ringerMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      </div>

      <div className="relative flex gap-3">
        <button
          onClick={() => { stopRingtone(); onReject(); }}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-gradient-to-br from-red-500 to-rose-600 hover:from-red-600 hover:to-rose-700 text-white text-sm font-semibold transition-all shadow-lg shadow-red-500/25 border border-white/15"
        >
          <PhoneOff size={16} /> Decline
        </button>
        <button
          onClick={() => { stopRingtone(); onAccept(); }}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 hover:from-emerald-600 hover:to-teal-600 text-white text-sm font-semibold transition-all shadow-lg shadow-emerald-500/30 border border-white/15 animate-pulse"
        >
          <Phone size={16} /> Answer
        </button>
      </div>
    </motion.div>
  );
}
