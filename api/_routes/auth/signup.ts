import type { VercelRequest, VercelResponse } from '@vercel/node';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { getDB, getRawSql } from '../../_lib/db.js';
import { signToken } from '../../_lib/auth.js';
import {
  ensureUsernameIndex,
  generateUniqueUsername,
  isUsernameTaken,
  isValidUsername,
  normalizeUsername,
} from '../../_lib/username.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const { name, username, email, password } = req.body ?? {};

  if (!name?.trim() || !email?.trim() || !password) {
    return res.status(400).json({ error: 'Name, email and password are required' });
  }
  if (String(password).length < 8) {
    return res.status(400).json({ error: 'Password must be at least 8 characters' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email))) {
    return res.status(400).json({ error: 'Invalid email address' });
  }

  await ensureUsernameIndex().catch(() => {});
  const sql = getRawSql();
  const db = getDB();
  const normalEmail = String(email).toLowerCase().trim();

  // Check duplicate email (case-insensitive)
  const existingEmail = await sql`SELECT id FROM users WHERE LOWER(email) = ${normalEmail} LIMIT 1`;
  if (existingEmail.length) {
    return res.status(409).json({ error: 'An account with this email already exists' });
  }

  // Auto-generate a unique @username if the user didn't supply one
  let cleanUsername = '';
  if (username && String(username).trim()) {
    cleanUsername = normalizeUsername(String(username));
    if (!isValidUsername(cleanUsername)) {
      return res.status(400).json({ error: 'Username must be 3–24 characters (letters, numbers, _ . -)' });
    }
    if (await isUsernameTaken(cleanUsername)) {
      return res.status(409).json({ error: `Username "@${cleanUsername}" is already taken` });
    }
  } else {
    cleanUsername = await generateUniqueUsername(String(name).trim() || normalEmail.split('@')[0]);
  }

  const hashed = await bcrypt.hash(String(password), 12);

  const { data: user, error } = await db
    .from('users')
    .insert({
      id:        uuidv4(),
      user_id:   cleanUsername,
      name:      String(name).trim().slice(0, 80),
      email:     normalEmail,
      password:  hashed,
      bio:       '',
      avatar:    '',
      is_online: true,
      last_seen: new Date().toISOString(),
    })
    .select('id, user_id, name, email, bio, avatar')
    .single();

  if (error || !user) {
    console.error('Signup error:', error);
    return res.status(500).json({ error: 'Failed to create account' });
  }

  const token = signToken({ id: user.id as string, userId: user.user_id as string });

  return res.status(201).json({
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
