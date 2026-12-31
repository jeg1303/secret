import Pusher from 'pusher-js';
import type {
  ChannelAuthorizationRequestParams,
  ChannelAuthorizationCallback,
} from 'pusher-js';

let pusherInstance: Pusher | null = null;

export function getPusher(): Pusher {
  if (!pusherInstance) {
    const key     = import.meta.env.VITE_PUSHER_KEY || '';
    const cluster = import.meta.env.VITE_PUSHER_CLUSTER || 'ap2';

    if (!key) {
      console.warn('Pusher key not configured – real-time features disabled');
    }

    pusherInstance = new Pusher(key, {
      cluster,
      forceTLS: true,
      // Custom channel authorization that always uses the latest JWT from localStorage
      channelAuthorization: {
        customHandler: (
          params: ChannelAuthorizationRequestParams,
          callback: ChannelAuthorizationCallback,
        ) => {
          const token = localStorage.getItem('nnp_token') || '';
          fetch('/api/pusher/auth', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded',
              Authorization: `Bearer ${token}`,
            },
            body: new URLSearchParams({
              socket_id:    params.socketId,
              channel_name: params.channelName,
            }),
          })
            .then((r) => r.json())
            .then((data) => callback(null, data))
            .catch((err) => callback(new Error(String(err)), null));
        },
      },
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
