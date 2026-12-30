import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../_lib/auth';
import { getDB } from '../_lib/db';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'PATCH') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const requestId = (req.query.requestId ?? req.params?.requestId) as string;
  const { action } = req.body ?? {};

  if (!['accept', 'reject'].includes(action)) {
    return res.status(400).json({ error: 'action must be accept or reject' });
  }

  const db = getDB();

  const { data: request } = await db
    .from('friend_requests')
    .select('id, from_id, to_id, status')
    .eq('id', requestId)
    .maybeSingle();

  if (!request) return res.status(404).json({ error: 'Request not found' });
  if (request.to_id !== me.id) return res.status(403).json({ error: 'Not authorized' });
  if (request.status !== 'pending') return res.status(409).json({ error: 'Request already responded' });

  // Update request status
  await db
    .from('friend_requests')
    .update({ status: action === 'accept' ? 'accepted' : 'rejected' })
    .eq('id', request.id);

  if (action === 'accept') {
    const [aId, bId] = [request.from_id, request.to_id].sort();

    // Create friendship (canonical order)
    await db.from('friendships').insert({ id: uuidv4(), user_a: aId, user_b: bId });

    // Pre-create conversation (canonical order)
    const [pA, pB] = [request.from_id, request.to_id].sort();
    const { data: existing } = await db
      .from('conversations')
      .select('id')
      .eq('participant_a', pA)
      .eq('participant_b', pB)
      .maybeSingle();

    if (!existing) {
      await db.from('conversations').insert({
        id:            uuidv4(),
        participant_a: pA,
        participant_b: pB,
      });
    }
  }

  return res.status(200).json({ ok: true, action });
}
