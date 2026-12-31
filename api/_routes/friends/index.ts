import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();

  // Fetch all friendships where I appear as user_a or user_b
  const { data: friendships, error } = await db
    .from('friendships')
    .select('user_a, user_b')
    .or(`user_a.eq.${me.id},user_b.eq.${me.id}`);

  if (error) return res.status(500).json({ error: 'Failed to fetch friends' });

  const friendIds = (friendships ?? []).map((f) =>
    f.user_a === me.id ? f.user_b : f.user_a
  );

  if (friendIds.length === 0) return res.status(200).json([]);

  const { data: friends } = await db
    .from('users')
    .select('id, user_id, name, avatar, is_online, last_seen, bio')
    .in('id', friendIds);

  return res.status(200).json(
    (friends ?? []).map((f) => ({
      _id:      f.id,
      userId:   f.user_id,
      name:     f.name,
      avatar:   f.avatar,
      isOnline: f.is_online,
      lastSeen: f.last_seen,
      bio:      f.bio,
    }))
  );
}
