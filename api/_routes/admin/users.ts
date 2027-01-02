import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { requireAdmin } from '../../_lib/adminAuth.js';
import { getRawSql } from '../../_lib/db.js';
import { ensurePushTable } from '../../_lib/push.js';
import {
  ensureUsernameIndex,
  generateUniqueUsername,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
} from '../../_lib/username.js';
import { ensureUserStatusColumns } from '../../_lib/userStatus.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const admin = requireAdmin(req, res);
  if (!admin) return;

  const sql = getRawSql();

  if (req.method === 'GET') {
    await Promise.all([
      ensurePushTable().catch(() => {}),
      ensureUsernameIndex().catch(() => {}),
      ensureUserStatusColumns().catch(() => {}),
    ]);
    const [users, counts] = await Promise.all([
      sql`
        SELECT
          u.id, u.user_id, u.name, u.email, u.bio, u.avatar,
          u.is_online, u.last_seen, u.created_at,
          COALESCE(u.is_blocked, false) AS is_blocked,
          COALESCE(u.is_suspended, false) AS is_suspended,
          u.suspended_until,
          COALESCE(u.block_reason, '') AS block_reason,
          (SELECT COUNT(*)::int FROM push_subscriptions ps WHERE ps.user_id = u.id) AS push_devices
        FROM users u
        ORDER BY u.created_at DESC
      `,
      sql`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS total_users,
          (SELECT COUNT(*)::int FROM users WHERE is_online = true) AS online_users,
          (SELECT COUNT(*)::int FROM users WHERE COALESCE(is_blocked, false) = true) AS blocked_users,
          (SELECT COUNT(*)::int FROM users WHERE COALESCE(is_suspended, false) = true) AS suspended_users,
          (SELECT COUNT(*)::int FROM conversations) AS total_conversations,
          (SELECT COUNT(*)::int FROM groups) AS total_groups,
          (SELECT COUNT(*)::int FROM messages) AS total_messages,
          (SELECT COUNT(*)::int FROM push_subscriptions) AS push_devices
      `,
    ]);

    return res.status(200).json({
      stats: counts[0] ?? {},
      users: Array.from(users),
    });
  }

  if (req.method === 'POST') {
    await ensureUsernameIndex().catch(() => {});
    const { name, username, email, password, bio } = req.body ?? {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: 'Name, email, and password are required' });
    }
    if (String(password).length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }
    const cleanEmail = String(email).toLowerCase().trim();
    const existing = await sql`SELECT id FROM users WHERE LOWER(email) = ${cleanEmail} LIMIT 1`;
    if (existing.length) {
      return res.status(409).json({ error: 'Email already registered' });
    }

    let finalUsername = '';
    if (username && String(username).trim()) {
      finalUsername = normalizeUsername(username);
      if (!isValidUsername(finalUsername)) {
        return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _ . -)' });
      }
      if (await isUsernameTaken(finalUsername)) {
        return res.status(409).json({ error: 'Username is already taken' });
      }
    } else {
      finalUsername = await generateUniqueUsername(cleanEmail.split('@')[0] || String(name));
    }

    const id = uuidv4();
    const hash = await bcrypt.hash(String(password), 10);

    const rows = await sql`
      INSERT INTO users (id, user_id, name, email, password, bio, avatar, is_online)
      VALUES (${id}, ${finalUsername}, ${String(name).trim()}, ${cleanEmail}, ${hash}, ${String(bio || '').trim()}, '', false)
      RETURNING id, user_id, name, email, bio, avatar, is_online, last_seen, created_at
    `;
    return res.status(201).json({ user: rows[0] });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
