import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { requireAuth } from '../../_lib/auth.js';
import { getRawSql } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const me = await requireAuth(req, res);
  if (!me) return;

  const { currentPassword, newPassword } = req.body ?? {};
  if (!newPassword || String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }

  const sql = getRawSql();
  const rows = await sql`SELECT password FROM users WHERE id = ${me.id} LIMIT 1`;
  if (!rows.length) return res.status(404).json({ error: 'User not found' });

  const stored = String(rows[0].password || '');
  const isGoogleOnly = stored.startsWith('google_oauth_');

  if (!isGoogleOnly) {
    if (!currentPassword) {
      return res.status(400).json({ error: 'Current password is required' });
    }
    const ok = await bcrypt.compare(String(currentPassword), stored);
    if (!ok) {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }
  }

  const hashed = await bcrypt.hash(String(newPassword), 12);
  await sql`UPDATE users SET password = ${hashed}, updated_at = NOW() WHERE id = ${me.id}`;

  return res.status(200).json({ ok: true, message: 'Password updated successfully' });
}
