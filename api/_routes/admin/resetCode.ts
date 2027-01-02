import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';
import { ensurePasswordResetsTable } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const id = String(req.query.id || '');
  if (!id) return res.status(400).json({ error: 'User ID required' });

  await ensurePasswordResetsTable();
  const sql = getRawSql();

  const existing = await sql`SELECT id, email, user_id FROM users WHERE id = ${id} LIMIT 1`;
  if (!existing.length) return res.status(404).json({ error: 'User not found' });

  const code = String(crypto.randomInt(100000, 999999));
  const codeHash = crypto.createHash('sha256').update(code).digest('hex');
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  await sql`DELETE FROM password_resets WHERE user_id = ${id}`;
  await sql`
    INSERT INTO password_resets (user_id, code_hash, expires_at)
    VALUES (${id}, ${codeHash}, ${expiresAt})
  `;

  return res.status(200).json({ code, expiresAt });
}
