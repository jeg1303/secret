import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();

  // Fetch pending requests where I am sender or receiver
  const { data: requests, error } = await db
    .from('friend_requests')
    .select('id, from_id, to_id, status, created_at')
    .or(`from_id.eq.${me.id},to_id.eq.${me.id}`)
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: 'Failed to fetch requests' });

  // Collect all user IDs we need to populate
  const userIds = [...new Set(requests!.flatMap((r) => [r.from_id, r.to_id]))];
  const { data: users } = await db
    .from('users')
    .select('id, user_id, name, avatar, is_online')
    .in('id', userIds);

  const userMap = Object.fromEntries((users ?? []).map((u) => [u.id as string, u]));

  const formatted = (requests ?? []).map((r) => ({
    _id:       r.id,
    from:      userMap[r.from_id as string] ? {
      _id:      userMap[r.from_id as string].id,
      userId:   userMap[r.from_id as string].user_id,
      name:     userMap[r.from_id as string].name,
      avatar:   userMap[r.from_id as string].avatar,
      isOnline: userMap[r.from_id as string].is_online,
    } : r.from_id,
    to:        r.to_id,
    status:    r.status,
    createdAt: r.created_at,
  }));

  return res.status(200).json(formatted);
}
