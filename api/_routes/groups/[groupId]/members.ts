import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const db = getDB();

  const { data: myMembership } = await db
    .from('group_members').select('role').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();

  if (!myMembership)                     return res.status(403).json({ error: 'Not a member' });
  if (myMembership.role !== 'admin')     return res.status(403).json({ error: 'Admin only' });

  const { userId } = req.body ?? {};
  if (!userId) return res.status(400).json({ error: 'userId required' });

  // Verify friendship
  const [aId, bId] = [me.id, userId].sort();
  const { data: friendship } = await db.from('friendships').select('id').eq('user_a', aId).eq('user_b', bId).maybeSingle();
  if (!friendship) return res.status(403).json({ error: 'Must be friends to add' });

  const { data: existing } = await db
    .from('group_members').select('id').eq('group_id', groupId).eq('user_id', userId).maybeSingle();
  if (existing) return res.status(409).json({ error: 'Already a member' });

  await db.from('group_members').insert({ id: uuidv4(), group_id: groupId, user_id: userId, role: 'member' });

  return res.status(201).json({ ok: true });
}
