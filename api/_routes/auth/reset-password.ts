import type { VercelRequest, VercelResponse } from '@vercel/node';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { getRawSql } from '../../_lib/db.js';
import { ensurePasswordResetsTable, normalizeUsername } from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { identifier, email, username, code, newPassword } = req.body ?? {};
  const rawId = String(identifier ?? email ?? username ?? '').trim();
  const cleanCode = String(code ?? '').trim();

  if (!rawId || !cleanCode || !newPassword) {
    return res.status(400).json({ error: 'Username/email, 6-digit code, and new password are required' });
  }
  if (String(newPassword).length < 8) {
    return res.status(400).json({ error: 'New password must be at least 8 characters' });
  }

  await ensurePasswordResetsTable();
  const sql = getRawSql();

  const emailClean = rawId.toLowerCase();
  const userClean = normalizeUsername(rawId);

  const users = await sql`
    SELECT id FROM users
    WHERE LOWER(email) = ${emailClean} OR LOWER(user_id) = ${userClean}
    LIMIT 1
  `;
  if (!users.length) {
    return res.status(400).json({ error: 'Invalid reset code or account' });
  }

  const userId = String(users[0].id);
  const codeHash = crypto.createHash('sha256').update(cleanCode).digest('hex');

  const resets = await sql`
    SELECT id, expires_at FROM password_resets
    WHERE user_id = ${userId} AND code_hash = ${codeHash}
    ORDER BY created_at DESC
    LIMIT 1
  `;

  if (!resets.length) {
    return res.status(400).json({ error: 'Invalid reset code' });
  }
  if (new Date(String(resets[0].expires_at)).getTime() < Date.now()) {
    await sql`DELETE FROM password_resets WHERE user_id = ${userId}`;
    return res.status(400).json({ error: 'Reset code expired — request a new one' });
  }

  const hashed = await bcrypt.hash(String(newPassword), 12);
  await sql`UPDATE users SET password = ${hashed}, updated_at = NOW() WHERE id = ${userId}`;
  await sql`DELETE FROM password_resets WHERE user_id = ${userId}`;

  return res.status(200).json({ ok: true, message: 'Password reset! You can now sign in.' });
}
