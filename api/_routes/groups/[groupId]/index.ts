import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const db = getDB();

  const { data: membership } = await db
    .from('group_members')
    .select('role')
    .eq('group_id', groupId)
    .eq('user_id', me.id)
    .maybeSingle();

  if (!membership || membership.role !== 'admin') {
    return res.status(403).json({ error: 'Admin only' });
  }

  const updates: Record<string, string> = {};
  if (req.body?.name?.trim())          updates.name        = req.body.name.trim().slice(0, 80);
  if (req.body?.description !== undefined) updates.description = String(req.body.description).trim().slice(0, 300);

  const { data: group, error } = await db
    .from('groups')
    .update(updates)
    .eq('id', groupId)
    .select('*')
    .single();

  if (error || !group) return res.status(500).json({ error: 'Update failed' });

  return res.status(200).json({ ...group, _id: group.id });
}
