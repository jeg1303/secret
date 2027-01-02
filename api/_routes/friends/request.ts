import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB, getRawSql } from '../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';
import { getPusherServer } from '../../_lib/pusherServer.js';
import { sendPushToUser } from '../../_lib/push.js';
import { normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const { toUserId } = req.body ?? {};
  if (!toUserId) return res.status(400).json({ error: 'Username is required' });

  const db = getDB();
  const sql = getRawSql();

  // Find target user by unique username (case-insensitive, @ optional)
  const cleanUsername = normalizeUsername(String(toUserId));
  const targetRows = await sql`
    SELECT id FROM users WHERE LOWER(user_id) = ${cleanUsername} LIMIT 1
  `;
  const target = targetRows[0] as { id: string } | undefined;

  if (!target) return res.status(404).json({ error: 'User not found' });
  if (target.id === me.id) return res.status(400).json({ error: "You can't add yourself" });

  const [aId, bId] = [me.id, target.id].sort();

  // Check if currently friends
  const { data: friendship } = await db
    .from('friendships')
    .select('id')
    .eq('user_a', aId)
    .eq('user_b', bId)
    .maybeSingle();

  if (friendship) return res.status(409).json({ error: 'Already friends' });

  // If the OTHER user already sent a pending request to me, tell the user clearly
  const incomingPending = await sql`
    SELECT id FROM friend_requests
    WHERE from_id = ${target.id} AND to_id = ${me.id} AND status = 'pending'
    LIMIT 1
  `;
  if (incomingPending.length) {
    return res.status(409).json({ error: 'This user already sent you a request — check Pending tab!' });
  }

  // If I already have a pending request to them, avoid duplicating pending rows
  const outgoingPending = await sql`
    SELECT id FROM friend_requests
    WHERE from_id = ${me.id} AND to_id = ${target.id} AND status = 'pending'
    LIMIT 1
  `;
  if (outgoingPending.length) {
    return res.status(409).json({ error: 'Request already sent and waiting for a reply' });
  }

  // Remove any previous declined / stale accepted rows between both users so requests can ALWAYS be re-sent!
  await sql`
    DELETE FROM friend_requests
    WHERE status != 'pending'
      AND (
        (from_id = ${me.id} AND to_id = ${target.id})
        OR (from_id = ${target.id} AND to_id = ${me.id})
      )
  `;

  // Insert (or cleanly reset via ON CONFLICT) the fresh pending friend request
  const newId = uuidv4();
  const rows = await sql`
    INSERT INTO friend_requests (id, from_id, to_id, status, created_at, updated_at)
    VALUES (${newId}, ${me.id}, ${target.id}, 'pending', NOW(), NOW())
    ON CONFLICT (from_id, to_id) DO UPDATE
      SET status = 'pending', created_at = NOW(), updated_at = NOW()
    RETURNING *
  `;
  const request = rows[0] as any;
  if (!request) return res.status(500).json({ error: 'Failed to send request' });

  // Notify recipient in real time + phone Web Push
  try {
    await Promise.all([
      getPusherServer().trigger(`private-user-${target.id}`, 'friend-request', {
        _id: request.id,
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
        tag: `nnp-friend-req-${me.id}`,
        data: { kind: 'friend-request' },
      }),
    ]);
  } catch (err) {
    console.error('Pusher notify error:', err);
  }

  return res.status(201).json(request);
}
