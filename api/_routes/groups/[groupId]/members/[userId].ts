import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../../_lib/auth.js';
import { getDB } from '../../../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const userId  = String(req.query.userId);
  const db = getDB();

  const { data: myMembership } = await db
    .from('group_members').select('role').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();

  if (!myMembership)                 return res.status(403).json({ error: 'Not a member' });
  if (myMembership.role !== 'admin') return res.status(403).json({ error: 'Admin only' });

  await db.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId);

  return res.status(200).json({ ok: true });
}
