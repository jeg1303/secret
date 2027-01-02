/**
 * Merged handler for two dynamic routes:
 *
 *   PATCH  /api/friends/request/:id  → accept or reject a friend request
 *   DELETE /api/friends/:id          → remove a friend
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAuth } from '../../_lib/auth.js';
import { getDB, getRawSql } from '../../_lib/db.js';
import { v4 as uuidv4 } from 'uuid';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const id = String((req.query as Record<string, unknown>).id ?? '');
  const db = getDB();
  const sql = getRawSql();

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

    if (action === 'reject') {
      // Delete the declined request so the sender can immediately send another request again later
      await sql`DELETE FROM friend_requests WHERE id = ${id}`;
      return res.status(200).json({ ok: true, action });
    }

    // Accept: mark accepted and safely create friendship + conversation
    await db
      .from('friend_requests')
      .update({ status: 'accepted' })
      .eq('id', id);

    const [aId, bId] = [request.from_id, request.to_id].sort();
    await sql`
      INSERT INTO friendships (id, user_a, user_b)
      VALUES (${uuidv4()}, ${aId}, ${bId})
      ON CONFLICT (user_a, user_b) DO NOTHING
    `;

    const { data: existing } = await db
      .from('conversations')
      .select('id')
      .eq('participant_a', aId)
      .eq('participant_b', bId)
      .maybeSingle();

    if (!existing) {
      await sql`
        INSERT INTO conversations (id, participant_a, participant_b)
        VALUES (${uuidv4()}, ${aId}, ${bId})
        ON CONFLICT (participant_a, participant_b) DO NOTHING
      `;
    }

    return res.status(200).json({ ok: true, action });
  }

  // ── DELETE → remove a friend ────────────────────────────────────────────
  if (req.method === 'DELETE') {
    const [aId, bId] = [me.id, id].sort();

    await db.from('friendships').delete().eq('user_a', aId).eq('user_b', bId);
    await sql`
      DELETE FROM friend_requests
      WHERE (from_id = ${me.id} AND to_id = ${id})
         OR (from_id = ${id} AND to_id = ${me.id})
    `;

    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
