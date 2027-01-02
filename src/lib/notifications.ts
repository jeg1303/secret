/**
 * Browser & Phone Web Push Notification + Web Audio API Sound Synthesizer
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

/** Call inside a click/tap handler so mobile browsers unlock Web Audio & call playback */
export function unlockAudio() {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const buf = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(ctx.destination);
    src.start(0);
  } catch {}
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

export function playMessageSound() {
  playTone(660, 0.14, 'sine', 0.07, 0);
  playTone(880, 0.22, 'sine', 0.06, 0.09);
}

export function playCallEndSound() {
  playTone(440, 0.14, 'sine', 0.06, 0);
  playTone(330, 0.22, 'sine', 0.05, 0.11);
}

export function playCallConnectedSound() {
  playTone(523.25, 0.12, 'sine', 0.05, 0);
  playTone(659.25, 0.16, 'sine', 0.05, 0.09);
}

export function startRingtone() {
  stopRingtone();
  const ring = () => {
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

// ── Browser / OS / Phone Notifications ───────────────────────────────────────

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function isPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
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

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** Check if this phone/browser already has an active Web Push subscription */
export async function isPushSubscribed(): Promise<boolean> {
  if (!isPushSupported()) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

/** Subscribe this phone/browser to real background Web Push notifications */
export async function subscribeToPhonePush(): Promise<{ ok: boolean; reason?: string }> {
  if (!isPushSupported()) {
    return { ok: false, reason: 'Push not supported in this browser (on iPhone, install to Home Screen first)' };
  }
  try {
    const perm = await requestNotificationPermission();
    if (perm !== 'granted') {
      return { ok: false, reason: 'Notification permission denied' };
    }

    const token = localStorage.getItem('nnp_token');
    if (!token) return { ok: false, reason: 'Not signed in' };

    const keyRes = await fetch('/api/notifications/vapid-key');
    const keyData = await keyRes.json();
    if (!keyData?.publicKey) {
      return { ok: false, reason: 'Server push keys not configured yet' };
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyData.publicKey) as unknown as BufferSource,
      });
    }

    const saveRes = await fetch('/api/notifications/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ subscription: sub.toJSON() }),
    });
    if (!saveRes.ok) return { ok: false, reason: 'Failed to save subscription' };
    return { ok: true };
  } catch (err) {
    console.error('Push subscribe error:', err);
    return { ok: false, reason: 'Could not enable phone notifications' };
  }
}

export async function unsubscribeFromPhonePush(): Promise<void> {
  if (!isPushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) {
      const token = localStorage.getItem('nnp_token');
      await fetch('/api/notifications/subscribe', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ endpoint: sub.endpoint }),
      }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch {}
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
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(opts.title, {
          body: opts.body,
          icon: opts.icon || '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: opts.tag,
          data: opts.data,
          renotify: true,
        } as NotificationOptions);
        return;
      }
    }
  } catch {}

  try {
    const n = new Notification(opts.title, {
      body: opts.body,
      icon: opts.icon || '/icons/icon-192.png',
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
          icon: opts.avatar || '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          tag: 'nnp-incoming-call',
          requireInteraction: true,
          vibrate: [300, 150, 300, 150, 300],
          data: { kind: 'call', convId: opts.convId },
        } as NotificationOptions);
        return;
      }
    }
  } catch {}

  try {
    const n = new Notification(title, {
      body,
      icon: opts.avatar || '/icons/icon-192.png',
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

export async function sendTestPhonePush(): Promise<{ ok: boolean; message: string }> {
  try {
    const token = localStorage.getItem('nnp_token');
    if (!token) return { ok: false, message: 'Not signed in' };
    const res = await fetch('/api/notifications/test', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (!res.ok) return { ok: false, message: data?.error || 'Test notification failed' };
    return { ok: true, message: `Sent test notification to ${data.sent}/${data.total} device(s)!` };
  } catch {
    return { ok: false, message: 'Failed to send test notification' };
  }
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
