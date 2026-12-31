import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../../_lib/auth.js';
import { getDB } from '../../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const convId = String(req.query.convId);
  const q      = String(req.query.q ?? '').trim();
  if (!q) return res.status(400).json({ error: 'q is required' });

  const db = getDB();

  const { data: conv } = await db
    .from('conversations')
    .select('participant_a, participant_b')
    .eq('id', convId)
    .maybeSingle();

  if (!conv || (conv.participant_a !== me.id && conv.participant_b !== me.id)) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const { data: messages } = await db
    .from('messages')
    .select('id, content, sender_id, created_at, type, deleted')
    .eq('conversation_id', convId)
    .eq('deleted', false)
    .ilike('content', `%${q}%`)
    .order('created_at', { ascending: false })
    .limit(20);

  return res.status(200).json(
    (messages ?? []).map((m) => ({
      _id:       m.id,
      content:   m.content,
      sender:    m.sender_id,
      type:      m.type,
      createdAt: m.created_at,
    }))
  );
}
