import React from 'react';
import { motion } from 'framer-motion';
import { Phone, PhoneOff, Video } from 'lucide-react';
import Avatar from '../layout/Avatar';
import type { CallState } from './CallModal';

interface Props {
  call: CallState;
  onAccept: () => void;
  onReject: () => void;
}

export default function IncomingCall({ call, onAccept, onReject }: Props) {
  return (
    <motion.div
      className="fixed top-4 right-4 z-[300] glass-dark rounded-3xl p-5 w-72 shadow-2xl"
      initial={{ x: 100, opacity: 0 }}
      animate={{ x: 0, opacity: 1 }}
      exit={{ x: 100, opacity: 0 }}
    >
      <div className="flex items-center gap-3 mb-4">
        <Avatar name={call.remoteUser.name} avatar={call.remoteUser.avatar} id={call.remoteUser.id} size="sm" />
        <div>
          <p className="text-white font-semibold text-sm">{call.remoteUser.name}</p>
          <p className="text-white/60 text-xs flex items-center gap-1">
            {call.type === 'video' ? <Video size={12} /> : <Phone size={12} />}
            Incoming {call.type} call…
          </p>
        </div>
      </div>
      <div className="flex gap-3">
        <button
          onClick={onReject}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-red-500 hover:bg-red-600 text-white text-sm font-medium transition-all"
        >
          <PhoneOff size={16} /> Decline
        </button>
        <button
          onClick={onAccept}
          className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-2xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-medium transition-all"
        >
          <Phone size={16} /> Answer
        </button>
      </div>
    </motion.div>
  );
}
