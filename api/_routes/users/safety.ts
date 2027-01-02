import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();
  const mode = String(req.query.mode || '');

  // GET /api/users/blocks
  if (req.method === 'GET' && mode === 'blocks') {
    const rows = await sql`
      SELECT u.id, u.user_id, u.name, u.avatar, ub.created_at
      FROM user_blocks ub
      JOIN users u ON u.id = ub.blocked_id
      WHERE ub.blocker_id = ${me.id}
      ORDER BY ub.created_at DESC
    `;
    return res.status(200).json({
      blocks: Array.from(rows).map((r: any) => ({
        _id: r.id,
        userId: r.user_id,
        name: r.name,
        avatar: r.avatar || '',
        blockedAt: r.created_at,
      })),
    });
  }

  // POST /api/users/block
  if (req.method === 'POST' && mode === 'block') {
    const targetId = String(req.body?.targetId || '');
    const action = req.body?.action === 'unblock' ? 'unblock' : 'block';
    if (!targetId || targetId === me.id) {
      return res.status(400).json({ error: 'Valid targetId required' });
    }
    if (action === 'block') {
      await sql`
        INSERT INTO user_blocks (blocker_id, blocked_id)
        VALUES (${me.id}, ${targetId})
        ON CONFLICT DO NOTHING
      `;
    } else {
      await sql`DELETE FROM user_blocks WHERE blocker_id = ${me.id} AND blocked_id = ${targetId}`;
    }
    return res.status(200).json({ ok: true, blocked: action === 'block' });
  }

  // POST /api/users/report
  if (req.method === 'POST' && mode === 'report') {
    const targetId = String(req.body?.targetId || '');
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    if (!targetId || targetId === me.id) {
      return res.status(400).json({ error: 'Valid targetId required' });
    }
    await sql`
      INSERT INTO user_reports (id, reporter_id, reported_id, reason, status)
      VALUES (${uuidv4()}, ${me.id}, ${targetId}, ${reason || 'Reported by user'}, 'open')
    `;
    return res.status(201).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
