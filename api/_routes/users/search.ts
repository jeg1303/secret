import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const username = normalizeUsername(String(req.query.userId ?? req.query.username ?? ''));
  if (!username) return res.status(400).json({ error: 'Username query param required' });

  const sql = getRawSql();
  const rows = await sql`
    SELECT id, user_id, name, bio, avatar, is_online, last_seen
    FROM users
    WHERE LOWER(user_id) = ${username}
    LIMIT 1
  `;
  const user = rows[0] as any;

  if (!user) return res.status(404).json({ error: 'User not found' });
  if (user.id === me.id) return res.status(400).json({ error: "That's your own username" });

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
