/**
 * Browser Notification + Web Audio API Sound Synthesizer
 * Zero external audio assets — works offline and in serverless builds.
 */

let audioCtx: AudioContext | null = null;
let ringtoneTimer: ReturnType<typeof setInterval> | null = null;
let dialToneTimer: ReturnType<typeof setInterval> | null = null;
let activeCallNotif: Notification | null = null;

function getAudioContext(): AudioContext | null {
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function playTone(freq: number, duration: number, type: OscillatorType = 'sine', volume = 0.08, delay = 0) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/** Crisp two-note glass chime for incoming messages */
export function playMessageSound() {
  playTone(660, 0.14, 'sine', 0.07, 0);
  playTone(880, 0.22, 'sine', 0.06, 0.09);
}

/** Subtle descending cue when a call ends */
export function playCallEndSound() {
  playTone(440, 0.14, 'sine', 0.06, 0);
  playTone(330, 0.22, 'sine', 0.05, 0.11);
}

/** Soft ascending cue when a call connects */
export function playCallConnectedSound() {
  playTone(523.25, 0.12, 'sine', 0.05, 0);
  playTone(659.25, 0.16, 'sine', 0.05, 0.09);
}

/** Looping pleasant ringtone for incoming calls */
export function startRingtone() {
  stopRingtone();
  const ring = () => {
    // Classic warm marimba-like triad pulse
    playTone(523.25, 0.18, 'triangle', 0.09, 0);
    playTone(659.25, 0.18, 'triangle', 0.08, 0.16);
    playTone(783.99, 0.26, 'triangle', 0.09, 0.32);
    playTone(1046.5, 0.32, 'sine', 0.06, 0.50);
  };
  ring();
  ringtoneTimer = setInterval(ring, 2400);
}

export function stopRingtone() {
  if (ringtoneTimer) {
    clearInterval(ringtoneTimer);
    ringtoneTimer = null;
  }
}

/** Looping soft ringback tone for outgoing calls */
export function startDialTone() {
  stopDialTone();
  const pulse = () => {
    playTone(440, 0.45, 'sine', 0.035, 0);
    playTone(480, 0.45, 'sine', 0.035, 0);
  };
  pulse();
  dialToneTimer = setInterval(pulse, 2600);
}

export function stopDialTone() {
  if (dialToneTimer) {
    clearInterval(dialToneTimer);
    dialToneTimer = null;
  }
}

// ── Browser / OS Notifications ───────────────────────────────────────────────

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

interface MessageNotifOpts {
  title: string;
  body: string;
  icon?: string;
  tag?: string;
  data?: Record<string, unknown>;
  onClick?: () => void;
}

export async function showMessageNotification(opts: MessageNotifOpts) {
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;

  try {
    // Prefer Service Worker notification when available (works better in background tabs / mobile)
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(opts.title, {
          body: opts.body,
          icon: opts.icon || '/icons/icon-192.svg',
          badge: '/icons/icon-192.svg',
          tag: opts.tag,
          data: opts.data,
          renotify: true,
        } as NotificationOptions);
        return;
      }
    }
  } catch {
    // Fall back to regular Notification API
  }

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: opts.icon || '/icons/icon-192.svg',
      tag: opts.tag,
    });
    n.onclick = () => {
      window.focus();
      opts.onClick?.();
      n.close();
    };
  } catch {}
}

export async function showCallNotification(opts: {
  callerName: string;
  callType: 'voice' | 'video';
  avatar?: string;
  convId?: string;
  onClick?: () => void;
}) {
  closeCallNotification();
  if (!isNotificationSupported() || Notification.permission !== 'granted') return;

  const title = `Incoming ${opts.callType} call`;
  const body = `${opts.callerName} is calling you…`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, {
          body,
          icon: opts.avatar || '/icons/icon-192.svg',
          badge: '/icons/icon-192.svg',
          tag: 'nnp-incoming-call',
          requireInteraction: true,
          vibrate: [300, 150, 300, 150, 300],
          data: { type: 'call', convId: opts.convId },
        } as NotificationOptions);
        return;
      }
    }
  } catch {}

  try {
    const n = new Notification(title, {
      body,
      icon: opts.avatar || '/icons/icon-192.svg',
      tag: 'nnp-incoming-call',
      requireInteraction: true,
    });
    activeCallNotif = n;
    n.onclick = () => {
      window.focus();
      opts.onClick?.();
      n.close();
      activeCallNotif = null;
    };
  } catch {}
}

export function closeCallNotification() {
  if (activeCallNotif) {
    try { activeCallNotif.close(); } catch {}
    activeCallNotif = null;
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistration().then((reg) => {
      reg?.getNotifications({ tag: 'nnp-incoming-call' }).then((list) => {
        list.forEach((n) => n.close());
      }).catch(() => {});
    }).catch(() => {});
  }
}
