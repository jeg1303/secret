import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';
import { deleteUserCompletely } from '../../_lib/userCleanup.js';
import {
  ensureUsernameIndex,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
} from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const id = String(req.query.id || '');
  if (!id) return res.status(400).json({ error: 'User ID required' });

  const sql = getRawSql();

  if (req.method === 'PATCH') {
    await ensureUsernameIndex().catch(() => {});
    const { name, username, email, bio, password } = req.body ?? {};
    const existing = await sql`SELECT id FROM users WHERE id = ${id} LIMIT 1`;
    if (!existing.length) return res.status(404).json({ error: 'User not found' });

    const updates: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (typeof name === 'string' && name.trim()) updates.name = name.trim();
    if (typeof bio === 'string') updates.bio = bio.trim();

    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.toLowerCase().trim();
      const dup = await sql`SELECT id FROM users WHERE LOWER(email) = ${cleanEmail} AND id != ${id} LIMIT 1`;
      if (dup.length) return res.status(409).json({ error: 'Email already used by another account' });
      updates.email = cleanEmail;
    }

    if (typeof username === 'string' && username.trim()) {
      const cleanUser = normalizeUsername(username);
      if (!isValidUsername(cleanUser)) {
        return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _ . -)' });
      }
      if (await isUsernameTaken(cleanUser, id)) {
        return res.status(409).json({ error: 'Username is already taken' });
      }
      updates.user_id = cleanUser;
    }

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
    try {
      await deleteUserCompletely(id);
      return res.status(200).json({ ok: true });
    } catch (err: any) {
      console.error('[admin delete user] failed:', err);
      return res.status(500).json({ error: err?.message || 'Failed to delete user' });
    }
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
