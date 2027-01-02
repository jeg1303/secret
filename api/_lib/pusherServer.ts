import Pusher from 'pusher';

let instance: Pusher | null = null;

export function getPusherServer(): Pusher {
  if (!instance) {
    instance = new Pusher({
      appId:   process.env.PUSHER_APP_ID!,
      key:     process.env.PUSHER_KEY!,
      secret:  process.env.PUSHER_SECRET!,
      cluster: process.env.PUSHER_CLUSTER || 'ap2',
      useTLS:  true,
    });
  }
  return instance;
}

export async function triggerConv(convId: string, event: string, data: unknown) {
  try {
    await getPusherServer().trigger(`private-conv-${convId}`, event, data);
  } catch (err) {
    console.error('Pusher trigger error:', err);
  }
}

export async function triggerGroup(groupId: string, event: string, data: unknown) {
  try {
    await getPusherServer().trigger(`private-group-${groupId}`, event, data);
  } catch (err) {
    console.error('Pusher trigger error:', err);
  }
}

export async function triggerUser(userId: string, event: string, data: unknown) {
  try {
    await getPusherServer().trigger(`private-user-${userId}`, event, data);
  } catch (err) {
    console.error('Pusher user trigger error:', err);
  }
}
