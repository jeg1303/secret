import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const userId = String(req.query.userId ?? '').trim();
  if (!userId) return res.status(400).json({ error: 'userId query param required' });

  const db = getDB();
  const { data: user, error } = await db
    .from('users')
    .select('id, user_id, name, bio, avatar, is_online, last_seen')
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !user) return res.status(404).json({ error: 'User not found' });
  if (user.id === me.id) return res.status(400).json({ error: "That's your own User ID" });

  return res.status(200).json({
    _id:      user.id,
    userId:   user.user_id,
    name:     user.name,
    bio:      user.bio,
    avatar:   user.avatar,
    isOnline: user.is_online,
    lastSeen: user.last_seen,
  });
}
