import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { getDB, getRawSql } from '../../_lib/db.js';
import { signToken } from '../../_lib/auth.js';
import { normalizeUsername } from '../../_lib/username.js';
import { ensureUserStatusColumns, getRestrictionMessage } from '../../_lib/userStatus.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const rawIdentifier = req.body?.identifier ?? req.body?.username ?? req.body?.email ?? '';
  const password = req.body?.password ?? '';

  if (!String(rawIdentifier).trim() || !password) {
    return res.status(400).json({ error: 'Username/email and password are required' });
  }

  const idClean = normalizeUsername(String(rawIdentifier));
  const emailClean = String(rawIdentifier).trim().toLowerCase();

  await ensureUserStatusColumns().catch(() => {});
  const sql = getRawSql();
  const rows = await sql`
    SELECT id, user_id, name, email, bio, avatar, password, is_blocked, is_suspended, suspended_until, block_reason
    FROM users
    WHERE LOWER(email) = ${emailClean} OR LOWER(user_id) = ${idClean}
    LIMIT 1
  `;
  const user = rows[0] as any;

  if (!user) {
    return res.status(401).json({ error: 'Invalid username/email or password' });
  }

  const restriction = getRestrictionMessage(user);
  if (restriction) {
    return res.status(403).json({ error: restriction });
  }

  if (String(user.password || '').startsWith('google_oauth_')) {
    return res.status(401).json({ error: 'This account uses Google Sign-In. Use "Continue with Google" or reset your password.' });
  }

  const valid = await bcrypt.compare(String(password), String(user.password));
  if (!valid) {
    return res.status(401).json({ error: 'Invalid username/email or password' });
  }

  const db = getDB();
  await db
    .from('users')
    .update({ is_online: true, last_seen: new Date().toISOString() })
    .eq('id', user.id);

  const token = signToken({ id: user.id as string, userId: user.user_id as string });
  return res.status(200).json({
    token,
    user: {
      _id:      user.id,
      userId:   user.user_id,
      name:     user.name,
      email:    user.email,
      bio:      user.bio,
      avatar:   user.avatar,
      isOnline: true,
    },
  });
}
