import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const socketId = req.body?.socket_id;
  const channel  = req.body?.channel_name;

  if (!socketId || !channel) {
    return res.status(400).json({ error: 'socket_id and channel_name required' });
  }

  const db = getDB();

  if (channel.startsWith('private-conv-')) {
    const convId = channel.replace('private-conv-', '');
    const { data: conv } = await db
      .from('conversations')
      .select('participant_a, participant_b')
      .eq('id', convId)
      .maybeSingle();

    if (!conv || (conv.participant_a !== me.id && conv.participant_b !== me.id)) {
      return res.status(403).json({ error: 'Access denied' });
    }
  }

  if (channel.startsWith('private-group-')) {
    const groupId = channel.replace('private-group-', '');
    const { data: membership } = await db
      .from('group_members').select('id').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();
    if (!membership) return res.status(403).json({ error: 'Access denied' });
  }

  if (channel.startsWith('private-user-')) {
    if (channel.replace('private-user-', '') !== me.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
  }

  if (channel.startsWith('presence-')) {
    if (channel.replace('presence-', '') !== me.id) {
      return res.status(403).json({ error: 'Access denied' });
    }
  }

  try {
    const auth = getPusherServer().authorizeChannel(socketId, channel);
    return res.status(200).json(auth);
  } catch (err) {
    console.error('Pusher auth error:', err);
    return res.status(500).json({ error: 'Auth failed' });
  }
}
