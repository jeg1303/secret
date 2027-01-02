import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';
import { normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const raw = String(req.query.q ?? req.query.username ?? req.query.userId ?? '').trim();
  const multi = req.query.multi === '1';
  const username = normalizeUsername(raw);
  const sql = getRawSql();

  if (multi) {
    if (!username) return res.status(200).json({ users: [] });
    const pattern = `%${username}%`;
    const rows = await sql`
      SELECT
        u.id, u.user_id, u.name, u.bio, u.avatar, u.is_online, u.last_seen,
        EXISTS (
          SELECT 1 FROM friendships f
          WHERE (f.user_a = LEAST(${me.id}::uuid, u.id) AND f.user_b = GREATEST(${me.id}::uuid, u.id))
        ) AS is_friend,
        EXISTS (
          SELECT 1 FROM friend_requests fr
          WHERE fr.status = 'pending'
            AND ((fr.from_id = ${me.id} AND fr.to_id = u.id) OR (fr.from_id = u.id AND fr.to_id = ${me.id}))
        ) AS request_pending
      FROM users u
      WHERE u.id != ${me.id}
        AND (LOWER(u.user_id) LIKE ${pattern} OR LOWER(u.name) LIKE ${pattern})
      ORDER BY (LOWER(u.user_id) = ${username}) DESC, (LOWER(u.user_id) LIKE ${username + '%'}) DESC, u.name ASC
      LIMIT 12
    `;

    return res.status(200).json({
      users: Array.from(rows).map((u: any) => ({
        _id: u.id,
        userId: u.user_id,
        name: u.name,
        bio: u.bio,
        avatar: u.avatar,
        isOnline: u.is_online,
        lastSeen: u.last_seen,
        isFriend: Boolean(u.is_friend),
        requestPending: Boolean(u.request_pending),
      })),
    });
  }

  if (!username) return res.status(400).json({ error: 'Username query param required' });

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
