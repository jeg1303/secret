import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../_lib/auth';
import { getDB } from '../_lib/db';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const friendId = String(req.query.friendId);
  const [aId, bId] = [me.id, friendId].sort();

  const db = getDB();

  await db.from('friendships').delete().eq('user_a', aId).eq('user_b', bId);

  // Clean up any friend requests between the two
  await db
    .from('friend_requests')
    .delete()
    .or(`and(from_id.eq.${me.id},to_id.eq.${friendId}),and(from_id.eq.${friendId},to_id.eq.${me.id})`);

  return res.status(200).json({ ok: true });
}
