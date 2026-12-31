/**
 * Merged handler for two formerly-separate dynamic routes:
 *
 *   PATCH  /api/friends/request/:id  → accept or reject a friend request
 *   DELETE /api/friends/:id          → remove a friend
 *
 * Vercel requires that all dynamic segments at the same level share one file.
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB } from '../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  // id is provided either via Vercel's query injection or via our Express proxy
  const id = String((req.query as Record<string, unknown>).id ?? '');
  const db = getDB();

  // ── PATCH → accept / reject a friend request ───────────────────────────
  if (req.method === 'PATCH') {
    const { action } = req.body ?? {};
    if (!['accept', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'action must be accept or reject' });
    }

    const { data: request } = await db
      .from('friend_requests')
      .select('id, from_id, to_id, status')
      .eq('id', id)
      .maybeSingle();

    if (!request) return res.status(404).json({ error: 'Request not found' });
    if (request.to_id !== me.id) return res.status(403).json({ error: 'Not authorized' });
    if (request.status !== 'pending') return res.status(409).json({ error: 'Request already responded' });

    await db
      .from('friend_requests')
      .update({ status: action === 'accept' ? 'accepted' : 'rejected' })
      .eq('id', id);

    if (action === 'accept') {
      const [aId, bId] = [request.from_id, request.to_id].sort();
      await db.from('friendships').insert({ id: uuidv4(), user_a: aId, user_b: bId });

      const { data: existing } = await db
        .from('conversations')
        .select('id')
        .eq('participant_a', aId)
        .eq('participant_b', bId)
        .maybeSingle();

      if (!existing) {
        await db.from('conversations').insert({
          id:            uuidv4(),
          participant_a: aId,
          participant_b: bId,
        });
      }
    }

    return res.status(200).json({ ok: true, action });
  }

  // ── DELETE → remove a friend ────────────────────────────────────────────
  if (req.method === 'DELETE') {
    const [aId, bId] = [me.id, id].sort();

    await db.from('friendships').delete().eq('user_a', aId).eq('user_b', bId);

    await db
      .from('friend_requests')
      .delete()
      .or(`and(from_id.eq.${me.id},to_id.eq.${id}),and(from_id.eq.${id},to_id.eq.${me.id})`);

    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
