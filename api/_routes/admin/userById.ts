import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const id = String(req.query.id || '');
  if (!id) return res.status(400).json({ error: 'User ID required' });

  const sql = getRawSql();

  if (req.method === 'PATCH') {
    const { name, email, bio, password } = req.body ?? {};
    const existing = await sql`SELECT id FROM users WHERE id = ${id} LIMIT 1`;
    if (!existing.length) return res.status(404).json({ error: 'User not found' });

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof email === 'string' && email.trim()) updates.email = email.toLowerCase().trim();
    if (typeof bio === 'string') updates.bio = bio.trim();
    if (typeof password === 'string' && password.trim()) {
      if (password.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters' });
      }
      updates.password = await bcrypt.hash(password, 10);
    }

    const rows = await sql`
      UPDATE users SET ${sql(updates as any)}
      WHERE id = ${id}
      RETURNING id, user_id, name, email, bio, avatar, is_online, last_seen, created_at
    `;
    return res.status(200).json({ user: rows[0] });
  }

  if (req.method === 'DELETE') {
    await sql`DELETE FROM users WHERE id = ${id}`;
    return res.status(200).json({ ok: true });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
