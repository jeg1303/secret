import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause } from 'lucide-react';

interface Props {
  src?: string;
  compact?: boolean;
}

const BAR_COUNT = 22;

function buildBars(seed: string): number[] {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const arr: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    h ^= h << 13;
    h ^= h >>> 17;
    h ^= h << 5;
    const raw = (Math.abs(h) % 100) / 100;
    const arch = 1 - Math.abs(i - BAR_COUNT / 2) / (BAR_COUNT / 1.5);
    arr.push(Math.round(24 + (raw * 0.68 + arch * 0.32) * 76));
  }
  return arr;
}

function fmt(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * Sleek dark pill voice-note player with circular white play button
 * and interactive waveform scrubber — modeled after modern iOS Liquid Glass chat.
 */
export default function VoiceNotePlayer({ src = '', compact = false }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [speed, setSpeed] = useState(1);

  const bars = useMemo(() => buildBars(src || 'niro'), [src]);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const onTime = () => {
      setCurrentTime(a.currentTime);
      if (Number.isFinite(a.duration) && a.duration > 0) {
        setProgress(a.currentTime / a.duration);
      }
    };
    const onMeta = () => {
      if (Number.isFinite(a.duration) && a.duration > 0) setDuration(a.duration);
    };
    const onEnded = () => {
      setPlaying(false);
      setProgress(0);
      setCurrentTime(0);
    };
    a.addEventListener('timeupdate', onTime);
    a.addEventListener('loadedmetadata', onMeta);
    a.addEventListener('durationchange', onMeta);
    a.addEventListener('ended', onEnded);
    return () => {
      a.removeEventListener('timeupdate', onTime);
      a.removeEventListener('loadedmetadata', onMeta);
      a.removeEventListener('durationchange', onMeta);
      a.removeEventListener('ended', onEnded);
    };
  }, [src]);

  async function toggle() {
    const a = audioRef.current;
    if (!a || !src) return;
    if (playing) {
      a.pause();
      setPlaying(false);
    } else {
      try {
        await a.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    }
  }

  function cycleSpeed() {
    const next = speed === 1 ? 1.5 : speed === 1.5 ? 2 : 1;
    setSpeed(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  }

  function seek(idx: number) {
    const a = audioRef.current;
    if (!a || !Number.isFinite(a.duration) || a.duration <= 0) return;
    const ratio = (idx + 0.5) / BAR_COUNT;
    a.currentTime = ratio * a.duration;
    setProgress(ratio);
  }

  return (
    <div
      className={`voice-pill flex items-center gap-2.5 rounded-full bg-[#12131c] text-white shadow-[0_8px_22px_rgba(15,23,42,0.22)] border border-white/15 ${
        compact ? 'px-2.5 py-1.5 min-w-[190px]' : 'px-3 py-2 min-w-[220px] max-w-[280px]'
      }`}
    >
      <audio ref={audioRef} src={src} preload="metadata" className="hidden" />
      <button
        type="button"
        onClick={toggle}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className="w-8 h-8 rounded-full bg-white text-[#12131c] flex items-center justify-center flex-shrink-0 shadow hover:scale-105 active:scale-95 transition-transform"
      >
        {playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" className="ml-0.5" />}
      </button>

      <div className="flex-1 flex items-center gap-[2.5px] h-7 cursor-pointer">
        {bars.map((h, i) => {
          const active = i / BAR_COUNT <= progress;
          return (
            <button
              key={i}
              type="button"
              onClick={() => seek(i)}
              aria-label="Seek voice note"
              className="flex-1 flex items-center justify-center h-full bg-transparent border-0 p-0"
            >
              <span
                className={`block w-[2.5px] rounded-full transition-colors duration-100 ${
                  active ? 'bg-cyan-300' : 'bg-white/45'
                } ${playing && active ? 'animate-pulse' : ''}`}
                style={{ height: `${h}%`, minHeight: '4px' }}
              />
            </button>
          );
        })}
      </div>

      <span className="text-[11px] font-mono text-white/80 tabular-nums pr-0.5 flex-shrink-0">
        {playing || currentTime > 0 ? fmt(currentTime) : fmt(duration)}
      </span>
      <button
        type="button"
        onClick={cycleSpeed}
        className="px-1.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[10px] font-bold text-white flex-shrink-0"
        title="Playback speed"
      >
        {speed}x
      </button>
    </div>
  );
}
