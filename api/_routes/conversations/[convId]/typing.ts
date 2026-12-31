import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';
import { triggerConv } from '../../../_lib/pusherServer.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const db = getDB();

  const { data: conv } = await db
    .from('conversations')
    .select('participant_a, participant_b')
    .eq('id', convId)
    .maybeSingle();

  if (!conv || (conv.participant_a !== me.id && conv.participant_b !== me.id)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  await triggerConv(convId, 'typing', { userId: me.id, name: me.name });

  return res.status(200).json({ ok: true });
}
