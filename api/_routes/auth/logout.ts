import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const db = getDB();
  await db
    .from('users')
    .update({ is_online: false, last_seen: new Date().toISOString() })
    .eq('id', me.id);

  return res.status(200).json({ ok: true });
}
