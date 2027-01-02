import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { getDB } from '../../_lib/db.js';

/**
 * POST /api/calls/signal
 * Body: { toUserId, type, payload, convId, callType }
 * type: 'call-offer' | 'answer' | 'ice-candidate' | 'call-end' | 'call-reject' | 'call-busy'
 *
 * Relays WebRTC signaling messages between peers via Pusher.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const { toUserId, type, payload, convId, callType } = req.body ?? {};
  if (!toUserId || !type) return res.status(400).json({ error: 'toUserId and type required' });

  const db = getDB();
  const [{ data: target }, { data: sender }] = await Promise.all([
    db.from('users').select('id, name').eq('id', toUserId).maybeSingle(),
    db.from('users').select('id, name, avatar').eq('id', me.id).maybeSingle(),
  ]);
  if (!target) return res.status(404).json({ error: 'User not found' });

  try {
    await getPusherServer().trigger(`private-user-${toUserId}`, 'call-signal', {
      from:     { id: me.id, name: sender?.name ?? me.name, avatar: sender?.avatar ?? undefined },
      type,
      payload:  payload ?? null,
      convId:   convId ?? null,
      callType: callType ?? 'voice',
    });
  } catch (err) {
    console.error('Pusher signal error:', err);
    return res.status(500).json({ error: 'Failed to send signal' });
  }

  return res.status(200).json({ ok: true });
}
