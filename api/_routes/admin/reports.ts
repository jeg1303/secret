import type { VercelRequest, VercelResponse } from '@vercel/node';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const admin = requireAdmin(req, res);
  if (!admin) return;
  const sql = getRawSql();

  if (req.method === 'GET') {
    const rows = await sql`
      SELECT
        ur.id, ur.reason, ur.status, ur.created_at,
        rep.id AS reporter_id, rep.name AS reporter_name, rep.user_id AS reporter_username,
        tgt.id AS reported_id, tgt.name AS reported_name, tgt.user_id AS reported_username
      FROM user_reports ur
      JOIN users rep ON rep.id = ur.reporter_id
      JOIN users tgt ON tgt.id = ur.reported_id
      ORDER BY ur.created_at DESC
      LIMIT 100
    `;
    return res.status(200).json({ reports: Array.from(rows) });
  }

  if (req.method === 'PATCH') {
    const id = String(req.query.id || '');
    const status = req.body?.status === 'resolved' ? 'resolved' : 'dismissed';
    await sql`UPDATE user_reports SET status = ${status} WHERE id = ${id}`;
    return res.status(200).json({ ok: true, status });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
