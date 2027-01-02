import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const me = await requireAuth(req, res);
  if (!me) return;

  const targetId = String(req.query.id || '');
  if (!targetId) return res.status(400).json({ error: 'User id required' });

  const sql = getRawSql();
  const rows = await sql`
    SELECT
      id, user_id, name, bio, avatar, is_online, last_seen, created_at,
      COALESCE(hide_online, false) AS hide_online
    FROM users
    WHERE id = ${targetId}
    LIMIT 1
  `;
  if (!rows.length) return res.status(404).json({ error: 'User not found' });
  const u = rows[0] as any;

  const [a, b] = [me.id, targetId].sort();
  const [friendRows, blockRows, mutualGroupsRows, convRows] = await Promise.all([
    sql`SELECT id FROM friendships WHERE user_a = ${a} AND user_b = ${b} LIMIT 1`,
    sql`SELECT blocked_id FROM user_blocks WHERE blocker_id = ${me.id} AND blocked_id = ${targetId} LIMIT 1`,
    sql`
      SELECT g.id, g.name
      FROM groups g
      JOIN group_members gm1 ON gm1.group_id = g.id AND gm1.user_id = ${me.id}
      JOIN group_members gm2 ON gm2.group_id = g.id AND gm2.user_id = ${targetId}
      LIMIT 10
    `,
    sql`SELECT id, disappear_hours FROM conversations WHERE participant_a = ${a} AND participant_b = ${b} LIMIT 1`,
  ]);

  let sharedMediaCount = 0;
  const convId = convRows[0]?.id ? String(convRows[0].id) : null;
  if (convId) {
    const mc = await sql`
      SELECT COUNT(*)::int AS n FROM messages
      WHERE conversation_id = ${convId} AND conv_type = 'conversation'
        AND type IN ('image', 'file') AND deleted = false
    `;
    sharedMediaCount = Number(mc[0]?.n || 0);
  }

  return res.status(200).json({
    _id: u.id,
    userId: u.user_id,
    name: u.name,
    bio: u.bio || '',
    avatar: u.avatar || '',
    isOnline: u.hide_online ? undefined : Boolean(u.is_online),
    lastSeen: u.hide_online ? null : u.last_seen,
    createdAt: u.created_at,
    isFriend: friendRows.length > 0,
    isBlockedByMe: blockRows.length > 0,
    convId,
    disappearHours: Number(convRows[0]?.disappear_hours || 0),
    sharedMediaCount,
    mutualGroups: Array.from(mutualGroupsRows).map((g: any) => ({ _id: g.id, name: g.name })),
  });
}
