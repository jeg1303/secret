/**
 * Built-in royalty-free Web Audio music loops for NIRO Status / Stories.
 * Plays instantaneously on desktop & mobile with zero external audio URLs.
 */

export interface StatusSong {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  emoji: string;
  chords: number[][];
  wave: OscillatorType;
}

export const STATUS_SONGS: StatusSong[] = [
  {
    id: 'midnight-lofi',
    title: 'Midnight Lo-Fi',
    artist: 'NIRO Vibes',
    bpm: 78,
    emoji: '🌙',
    wave: 'triangle',
    chords: [
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [164.81, 196.0, 246.94, 329.63],
    ],
  },
  {
    id: 'chill-waves',
    title: 'Chill Waves',
    artist: 'Ocean Drift',
    bpm: 70,
    emoji: '🌊',
    wave: 'sine',
    chords: [
      [196.0, 246.94, 293.66, 369.99],
      [164.81, 196.0, 246.94, 293.66],
      [220.0, 261.63, 329.63, 392.0],
      [146.83, 220.0, 261.63, 329.63],
    ],
  },
  {
    id: 'golden-sunset',
    title: 'Golden Sunset',
    artist: 'Warm Breeze',
    bpm: 92,
    emoji: '🌅',
    wave: 'sine',
    chords: [
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
      [174.61, 220.0, 261.63, 329.63],
      [196.0, 246.94, 293.66, 349.23],
    ],
  },
  {
    id: 'electric-pulse',
    title: 'Electric Pulse',
    artist: 'Neon Drive',
    bpm: 112,
    emoji: '⚡',
    wave: 'sawtooth',
    chords: [
      [146.83, 220.0, 261.63, 349.23],
      [130.81, 196.0, 246.94, 329.63],
      [116.54, 174.61, 233.08, 293.66],
      [130.81, 196.0, 261.63, 329.63],
    ],
  },
  {
    id: 'rainy-jazz',
    title: 'Rainy Jazz',
    artist: 'Cafe Corner',
    bpm: 82,
    emoji: '☕',
    wave: 'triangle',
    chords: [
      [293.66, 349.23, 440.0, 523.25],
      [196.0, 246.94, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
    ],
  },
  {
    id: 'dreamy-synth',
    title: 'Dreamy Synth',
    artist: 'Starlight',
    bpm: 96,
    emoji: '✨',
    wave: 'sine',
    chords: [
      [246.94, 329.63, 392.0, 493.88],
      [220.0, 293.66, 369.99, 440.0],
      [196.0, 246.94, 329.63, 392.0],
      [185.0, 246.94, 293.66, 369.99],
    ],
  },
];

export const STATUS_BACKGROUNDS: { id: string; label: string; css: string }[] = [
  { id: 'niro', label: 'NIRO', css: 'linear-gradient(135deg, #06b6d4 0%, #6366f1 50%, #9333ea 100%)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg, #f97316 0%, #ec4899 55%, #8b5cf6 100%)' },
  { id: 'emerald', label: 'Emerald', css: 'linear-gradient(135deg, #059669 0%, #0d9488 55%, #0284c7 100%)' },
  { id: 'midnight', label: 'Midnight', css: 'linear-gradient(135deg, #09090b 0%, #1e1b4b 55%, #312e81 100%)' },
  { id: 'rose', label: 'Rose', css: 'linear-gradient(135deg, #e11d48 0%, #be185d 55%, #7e22ce 100%)' },
  { id: 'gold', label: 'Gold', css: 'linear-gradient(135deg, #d97706 0%, #b45309 50%, #1c1917 100%)' },
];

export function getStatusBgCss(id: string): string {
  return STATUS_BACKGROUNDS.find((b) => b.id === id)?.css || STATUS_BACKGROUNDS[0].css;
}

let activeCtx: AudioContext | null = null;
let activeTimer: ReturnType<typeof setInterval> | null = null;

export function stopStatusSong() {
  if (activeTimer) {
    clearInterval(activeTimer);
    activeTimer = null;
  }
}

export function playStatusSong(songId: string) {
  stopStatusSong();
  const song = STATUS_SONGS.find((s) => s.id === songId);
  if (!song) return;

  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!activeCtx) activeCtx = new Ctx();
    if (activeCtx.state === 'suspended') activeCtx.resume().catch(() => {});

    const ctx = activeCtx;
    const stepMs = (60 / song.bpm) * 1000 * 2;
    let step = 0;

    const playChord = () => {
      const chord = song.chords[step % song.chords.length];
      const now = ctx.currentTime;
      const dur = stepMs / 1000;

      // Soft lowpass filter for warm music vibe
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = song.wave === 'sawtooth' ? 900 : 1800;
      filter.connect(ctx.destination);

      chord.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = song.wave;
        osc.frequency.setValueAtTime(freq, now + idx * 0.04);
        const peak = song.wave === 'sawtooth' ? 0.018 : 0.032;
        gain.gain.setValueAtTime(0.0001, now + idx * 0.04);
        gain.gain.exponentialRampToValueAtTime(peak, now + idx * 0.04 + 0.14);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.96);
        osc.connect(gain);
        gain.connect(filter);
        osc.start(now + idx * 0.04);
        osc.stop(now + dur + 0.05);
      });

      // Subtle warm bass note
      const bass = ctx.createOscillator();
      const bGain = ctx.createGain();
      bass.type = 'sine';
      bass.frequency.setValueAtTime(chord[0] / 2, now);
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.exponentialRampToValueAtTime(0.045, now + 0.08);
      bGain.gain.exponentialRampToValueAtTime(0.0001, now + dur * 0.92);
      bass.connect(bGain);
      bGain.connect(ctx.destination);
      bass.start(now);
      bass.stop(now + dur + 0.04);

      step++;
    };

    playChord();
    activeTimer = setInterval(playChord, stepMs);
  } catch {}
}
