import Pusher from 'pusher-js';

let pusherInstance: Pusher | null = null;

export function getPusher(): Pusher {
  if (!pusherInstance) {
    const key = import.meta.env.VITE_PUSHER_KEY || '';
    const cluster = import.meta.env.VITE_PUSHER_CLUSTER || 'ap2';

    if (!key) {
      console.warn('Pusher key not configured – real-time features disabled');
    }

    pusherInstance = new Pusher(key, {
      cluster,
      authEndpoint: '/api/pusher/auth',
      auth: {
        headers: {
          Authorization: `Bearer ${localStorage.getItem('nnp_token') || ''}`,
        },
      },
      forceTLS: true,
    });
  }
  return pusherInstance;
}

export function disconnectPusher() {
  if (pusherInstance) {
    pusherInstance.disconnect();
    pusherInstance = null;
  }
}

export function updatePusherAuth(token: string) {
  disconnectPusher();
  localStorage.setItem('nnp_token', token);
}
