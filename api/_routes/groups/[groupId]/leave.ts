import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const groupId = String(req.query.groupId);
  const db = getDB();

  const { data: membership } = await db
    .from('group_members').select('id, role').eq('group_id', groupId).eq('user_id', me.id).maybeSingle();

  if (!membership) return res.status(404).json({ error: 'Not a member' });

  await db.from('group_members').delete().eq('group_id', groupId).eq('user_id', me.id);

  // If the leaver was the only admin, promote the earliest remaining member
  const { data: remaining } = await db
    .from('group_members').select('id, role').eq('group_id', groupId).order('created_at', { ascending: true });

  if ((remaining ?? []).length > 0 && !(remaining ?? []).some((m) => m.role === 'admin')) {
    await db.from('group_members').update({ role: 'admin' }).eq('id', remaining![0].id);
  }

  return res.status(200).json({ ok: true });
}
