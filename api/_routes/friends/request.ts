import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { sendPushToUser } from '../../_lib/push.js';
import { getRawSql } from '../../_lib/db.js';
import { normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const { toUserId } = req.body ?? {};
  if (!toUserId) return res.status(400).json({ error: 'toUserId is required' });

  const db = getDB();

  // Find the target user by their unique username (case-insensitive, @ optional)
  const cleanUsername = normalizeUsername(String(toUserId));
  const sql = getRawSql();
  const targetRows = await sql`
    SELECT id FROM users WHERE LOWER(user_id) = ${cleanUsername} LIMIT 1
  `;
  const target = targetRows[0] as { id: string } | undefined;

  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === me.id) return res.status(400).json({ error: "You can't add yourself" });

  const [aId, bId] = [me.id, target.id].sort();

  // Check already friends
  const { data: friendship } = await db
    .from('friendships')
    .select('id')
    .eq('user_a', aId)
    .eq('user_b', bId)
    .maybeSingle();

  if (friendship) return res.status(409).json({ error: 'Already friends' });

  // Check duplicate pending request (either direction)
  const { data: dup } = await db
    .from('friend_requests')
    .select('id')
    .or(`and(from_id.eq.${me.id},to_id.eq.${target.id}),and(from_id.eq.${target.id},to_id.eq.${me.id})`)
    .eq('status', 'pending')
    .maybeSingle();

  if (dup) return res.status(409).json({ error: 'Request already sent' });

  const { data: request, error } = await db
    .from('friend_requests')
    .insert({ id: uuidv4(), from_id: me.id, to_id: target.id, status: 'pending' })
    .select()
    .single();

  if (error) return res.status(500).json({ error: 'Failed to send request' });

  // Notify recipient in real time + phone Web Push
  try {
    await Promise.all([
      getPusherServer().trigger(`private-user-${target.id}`, 'friend-request', {
        _id:       request.id,
        from: {
          _id:    me.id,
          userId: me.userId,
          name:   me.name,
        },
        status:    'pending',
        createdAt: request.created_at,
      }),
      sendPushToUser(String(target.id), {
        title: 'New Friend Request',
        body: `${me.name} sent you a friend request`,
        tag: 'nnp-friend-req',
        data: { kind: 'friend-request' },
      }),
    ]);
  } catch (err) {
    console.error('Pusher notify error:', err);
  }

  return res.status(201).json(request);
}
