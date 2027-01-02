import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Trash2, Send } from 'lucide-react';
import toast from 'react-hot-toast';
import type { PreparedUpload } from '../../lib/fileUpload';

interface Props {
  onSend: (upload: PreparedUpload) => void;
  disabled?: boolean;
}

export default function VoiceNoteRecorder({ onSend, disabled }: Props) {
  const [recording, setRecording] = useState(false);
  const [secs, setSecs] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  async function startRecording() {
    if (disabled) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const mr = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      mr.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.start(250);
      mediaRecorderRef.current = mr;
      setSecs(0);
      setRecording(true);
      timerRef.current = setInterval(() => setSecs((s) => s + 1), 1000);
    } catch {
      toast.error('Allow microphone permission to record voice notes');
    }
  }

  function cancelRecording() {
    if (timerRef.current) clearInterval(timerRef.current);
    mediaRecorderRef.current?.stop();
    streamRef.current?.getTracks().forEach((t) => t.stop());
    chunksRef.current = [];
    setRecording(false);
    setSecs(0);
  }

  function finishAndSend() {
    const mr = mediaRecorderRef.current;
    if (!mr) return;
    if (timerRef.current) clearInterval(timerRef.current);
    mr.onstop = () => {
      const type = mr.mimeType || 'audio/webm';
      const blob = new Blob(chunksRef.current, { type });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setRecording(false);
      setSecs(0);
      if (blob.size < 400) {
        toast.error('Voice note too short');
        return;
      }
      if (blob.size > 2.8 * 1024 * 1024) {
        toast.error('Voice note too long (max ~2 min)');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const ext = type.includes('mp4') ? 'm4a' : 'webm';
        onSend({
          file: String(reader.result),
          fileName: `voice-note-${Date.now()}.${ext}`,
          fileType: type,
          isImage: false,
          sizeBytes: blob.size,
        });
      };
      reader.readAsDataURL(blob);
    };
    mr.stop();
  }

  const fmt = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  if (recording) {
    return (
      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/15 border border-red-500/35 flex-shrink-0">
        <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
        <span className="text-[11px] font-mono font-semibold text-red-400">{fmt(secs)}</span>
        <button type="button" onClick={cancelRecording} className="p-1 rounded-full text-white/60 hover:text-red-400" title="Cancel">
          <Trash2 size={14} />
        </button>
        <button type="button" onClick={finishAndSend} className="p-1.5 rounded-full bg-emerald-600 text-white hover:bg-emerald-500" title="Send voice note">
          {secs < 1 ? <Square size={12} /> : <Send size={12} />}
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={startRecording}
      disabled={disabled}
      title="Record voice note"
      className="p-2 rounded-full text-white/60 hover:text-emerald-400 hover:bg-white/10 transition-colors flex-shrink-0 disabled:opacity-40"
    >
      <Mic size={17} />
    </button>
  );
}
